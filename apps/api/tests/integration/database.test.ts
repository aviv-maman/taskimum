import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "@playwright/test";
import { eq, sql } from "drizzle-orm";
import { readEnv, testSettings } from "../../src/config/env.ts";
import { createDatabase } from "../../src/db/client.ts";
import { requireFilter } from "../../src/db/mutations.ts";
import { recoveryCodes, sessions, users } from "../../src/db/schema/auth.ts";
import { otpLimits } from "../../src/db/schema/otp-limits.ts";
import { securityEvents } from "../../src/db/schema/security-events.ts";
import { workspaces } from "../../src/db/schema/workspaces.ts";

const database = createDatabase(readEnv(testSettings()));
const { db } = database;
const pool = db.$client;
test.beforeAll(() => database.initialize());
test.afterAll(() => database.close());
const stamp = "2026-01-01 12:34:56.123456+00";
const digest = Buffer.from(Array.from({ length: 32 }, (_, i) => (i % 2 === 0 ? i : 256 - i)));
const rollback = new Error("discard synthetic rows");

test("typed mappings, row locks and mutation filters", async () => {
  await assert.rejects(
    db.transaction(async (tx) => {
      const [user, other] = await tx
        .insert(users)
        .values([
          { authVersion: 9007199254740993n, email: `${randomUUID()}@example.invalid`, name: "One" },
          { email: `${randomUUID()}@example.invalid`, name: "Two" },
        ])
        .returning();
      assert(user && other);
      assert.equal(user.id[14], "7");
      assert.equal(user.authVersion, 9007199254740993n);
      assert.equal(other.authVersion, 0n);
      const [workspace] = await tx
        .insert(workspaces)
        .values({
          name: "Personal workspace",
          ownerUserId: user.id,
          slug: `ws-${randomBytes(12).toString("hex")}`,
          timeZone: "UTC",
        })
        .returning();
      assert.equal(workspace?.id[14], "7");
      assert(workspace);
      const [renamed] = await tx
        .update(workspaces)
        .set({ name: "Changed" })
        .where(eq(workspaces.ownerUserId, user.id))
        .returning();
      assert.equal(renamed?.slug, workspace.slug);
      const filter = eq(users.id, user.id);
      for (const missing of [undefined, null]) {
        assert.throws(() => tx.update(users).set({ name: "bad" }).where(requireFilter(missing)));
        assert.throws(() => tx.delete(sessions).where(requireFilter(missing)));
      }
      await tx.update(users).set({ name: "Renamed" }).where(requireFilter(filter));
      const [untouched] = await tx
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, other.id));
      assert.equal(untouched?.name, "Two");
      const [session] = await tx
        .insert(sessions)
        .values({
          createdAt: stamp,
          expiresAt: sql`clock_timestamp()+interval '7 days'`,
          ipAddress: "2001:db8::1",
          tokenDigest: digest,
          updatedAt: stamp,
          userId: user.id,
        })
        .returning();
      assert(session);
      assert.equal(session.id[14], "7");
      assert(Buffer.isBuffer(session.tokenDigest));
      assert(session.tokenDigest.equals(digest));
      const [stored] = await tx
        .select({ digest: sessions.tokenDigest })
        .from(sessions)
        .where(eq(sessions.id, session.id));
      assert(stored?.digest.equals(digest));
      assert.equal(session.ipAddress, "2001:db8::1");
      assert.match(session.createdAt, /\.123456/);
      const [code] = await tx
        .insert(recoveryCodes)
        .values({ codeDigest: digest, slot: 1, userId: user.id })
        .returning();
      assert.equal(code?.id[14], "7");
      assert.deepEqual(code?.codeDigest, digest);
      await tx.select().from(recoveryCodes).where(eq(recoveryCodes.userId, user.id)).for("update");
      const [history] = await tx
        .insert(otpLimits)
        .values({ identifier: randomBytes(32), requestTimes: [stamp, stamp], scope: "ip" })
        .returning();
      assert(history);
      assert.equal(history.id[14], "7");
      assert.equal(history.requestTimes.length, 2);
      assert.equal(history.requestTimes[0], history.requestTimes[1]);
      assert.match(history.requestTimes[0] ?? "", /\.123456/);
      const [locked] =
        await tx.execute(sql`insert into otp_limits(scope,identifier) values ('ip',${history.identifier})
      on conflict(scope,identifier) do select for update returning id`);
      assert.equal(locked?.id, history.id);
      const [event] = await tx
        .insert(securityEvents)
        .values({ eventType: "sign_out", outcome: "unconfirmed", userId: user.id })
        .returning();
      assert(event);
      assert.equal(event.id[14], "7");
      await tx.delete(securityEvents).where(eq(securityEvents.id, event.id));
      throw rollback;
    }),
    (e) => e === rollback,
  );
});

test("both device records round-trip host addresses and nullable families", async () => {
  type Device = Pick<typeof sessions.$inferSelect, "browserFamily" | "ipAddress" | "osFamily">;
  await assert.rejects(
    db.transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({ email: `${randomUUID()}@example.invalid`, name: "Test" })
        .returning();
      assert(user);
      for (const device of [
        { browserFamily: "Firefox", ipAddress: "192.0.2.11", osFamily: "Linux" },
        { browserFamily: "Safari", ipAddress: "2001:db8::11", osFamily: "iOS" },
        { browserFamily: "Edge", ipAddress: null, osFamily: null },
        { browserFamily: null, ipAddress: null, osFamily: "Android" },
        { browserFamily: null, ipAddress: null, osFamily: null },
      ] as const) {
        const savedSessions: Device[] = await tx
          .insert(sessions)
          .values({
            ...device,
            createdAt: stamp,
            expiresAt: sql`now()+interval '1 hour'`,
            tokenDigest: randomBytes(32),
            updatedAt: stamp,
            userId: user.id,
          })
          .returning({
            browserFamily: sessions.browserFamily,
            ipAddress: sessions.ipAddress,
            osFamily: sessions.osFamily,
          });
        const savedEvents: Device[] = await tx
          .insert(securityEvents)
          .values({
            ...device,
            eventType: "sign_in",
            outcome: "success",
            userId: user.id,
          })
          .returning({
            browserFamily: securityEvents.browserFamily,
            ipAddress: securityEvents.ipAddress,
            osFamily: securityEvents.osFamily,
          });
        assert.deepEqual(savedSessions, [device]);
        assert.deepEqual(savedEvents, [device]);
      }
      throw rollback;
    }),
    (error) => error === rollback,
  );
});

test("database constraints reject invalid digests, subnets and unsupported device labels", async () => {
  const indexes =
    await pool`select pg_get_indexdef(indexrelid) as definition from pg_index where indrelid='sessions'::regclass
    and pg_get_indexdef(indexrelid,1,true)='token_digest'`;
  assert(indexes.length === 1 && indexes[0]?.definition.startsWith("CREATE UNIQUE INDEX "));
  await pool.begin(async (tx) => {
    const [user] =
      await tx`insert into users(email,name) values(${`${randomUUID()}@example.invalid`},'Test') returning id`;
    assert(user);
    await tx`insert into sessions(user_id,token_digest,created_at,updated_at,expires_at)
      values(${user.id},${digest},now(),now(),now()+interval '1 hour')`;
    for (const [value, code] of [
      [null, "23502"],
      [digest, "23505"],
      [Buffer.alloc(31), "23514"],
      [Buffer.alloc(33), "23514"],
    ] as const) {
      await assert.rejects(
        tx.savepoint(async (s) => {
          await s`insert into sessions(user_id,token_digest,created_at,updated_at,expires_at)
          values(${user.id},${value},now(),now(),now()+interval '1 hour')`;
        }),
        { code },
      );
    }
    for (const column of ["ip_address", "browser_family", "os_family"]) {
      const bad =
        column === "ip_address"
          ? ["192.0.2.0/24", "2001:db8::/64", "invalid", ""]
          : [
              "",
              "x",
              "x".repeat(64),
              "x".repeat(65),
              column === "browser_family" ? " Chrome " : " Linux ",
            ];
      for (const value of bad) {
        const code = column === "ip_address" && !value.includes("/") ? "22P02" : "23514";
        await assert.rejects(
          tx.savepoint(async (s) => {
            await s`insert into sessions(user_id,token_digest,created_at,updated_at,expires_at,${s(column)})
            values(${user.id},${randomBytes(32)},now(),now(),now()+interval '1 hour',${value})`;
          }),
          { code },
        );
        await assert.rejects(
          tx.savepoint(async (s) => {
            await s`insert into security_events(event_type,outcome,${s(column)}) values('sign_in','success',${value})`;
          }),
          { code },
        );
      }
    }
    await tx.rollback();
  });
});

test("workspace shape and collisions roll back the user and workspace together", async () => {
  const slug = `ws-${randomBytes(12).toString("hex")}`;
  for (const [second, code] of [
    [slug, "23505"],
    ["ws-short", "23514"],
    [slug.toUpperCase(), "23514"],
  ] as const) {
    const email = `${randomUUID()}@example.invalid`;
    let attempts = 0;
    await assert.rejects(
      pool.begin(async (tx) => {
        attempts++;
        for (const [address, value] of [
          [email, slug],
          [`other-${email}`, second],
        ] as const) {
          const [owner] =
            await tx`insert into users(email,name) values(${address},'Test') returning id`;
          assert(owner);
          await tx`insert into workspaces(owner_user_id,name,slug,time_zone) values(${owner.id},'Test',${value},'UTC')`;
        }
      }),
      { code },
    );
    assert.equal(attempts, 1);
    assert.equal((await pool`select id from users where email=${email}`).length, 0);
    assert.equal((await pool`select id from workspaces where slug=${slug}`).length, 0);
  }
});

test("runtime privileges reject protected operations", async () => {
  // Each statement runs in a transaction which also rolls back on unexpected success.
  for (const statement of [
    "select * from drizzle.__drizzle_migrations",
    "create table public.forbidden (id int)",
    "delete from users where false",
    "delete from workspaces where false",
    "update workspaces set slug=slug where false",
    "update workspaces set owner_user_id=owner_user_id where false",
    "update users set id=id where false",
    "update sessions set token_digest=token_digest where false",
    "update verifications set auth_version=auth_version where false",
    "update otp_limits set identifier=identifier where false",
    "update recovery_codes set code_digest=code_digest where false",
    "delete from application_settings where false",
    "insert into application_settings(id,owner_user_id,registration_mode) values(default,uuidv7(),'open')",
    "update application_settings set owner_user_id=owner_user_id where false",
    "update security_events set outcome='success' where false",
    "select * from security_events where false for update",
    "insert into authentication_key_state default values",
    "update authentication_key_state set updated_at=now() where false",
    "delete from authentication_key_state where false",
  ]) {
    await assert.rejects(
      pool.begin(async (tx) => {
        await tx.unsafe(statement);
        throw rollback;
      }),
      { code: "42501" },
      statement,
    );
  }
});

test("verification matrix accepts exactly the six valid null patterns", async () => {
  const patterns: Record<string, number> = {
    "account-recovery": 59,
    "email-change-current": 55,
    "email-change-new": 55,
    "owner-recovery": 51,
    registration: 0,
    "sign-in": 3,
    unknown: -1,
  };
  await pool.begin(async (tx) => {
    const identifier = randomBytes(32).toString("hex");
    for (const [kind, expected] of Object.entries(patterns)) {
      for (let mask = 0; mask < 64; mask++) {
        const attempt = () =>
          tx.savepoint(async (s) => {
            const [row] = await s`insert into verifications
        (identifier,code_digest,kind,user_id,auth_version,initiating_session_id,recovery_code_id,address_change_digest,authorization_expires_at,created_at,updated_at,expires_at)
        values (${identifier},${digest},${kind},${mask & 1 ? randomUUID() : null},${mask & 2 ? "9007199254740993" : null},
          ${mask & 4 ? randomUUID() : null},${mask & 8 ? randomUUID() : null},${mask & 16 ? digest : null},
          ${mask & 32 ? stamp : null},${stamp}::timestamptz-interval '300 seconds',${stamp},${stamp})
        returning id, (extract(epoch from authorization_expires_at)*1000000)::bigint::text as micros`;
            assert.equal(row?.id[14], "7");
            if (mask & 32) assert.equal(row?.micros, "1767270896123456");
            await s`delete from verifications where identifier=${identifier}`;
          });
        if (mask === expected) await attempt();
        else await assert.rejects(attempt(), { code: "23514" }, `${kind} ${mask}`);
      }
    }
    await tx.rollback();
  });
});

test("accounting, events and expiry checks reject invalid records", async () => {
  await pool.begin(async (tx) => {
    const identifier = randomBytes(32);

    const invalid = async (statement: string) =>
      assert.rejects(
        tx.savepoint(async (s) => {
          await s.unsafe(statement);
        }),
        { code: "23514" },
      );
    for (const [scope, requests, failures] of [
      ["email", 5, 10],
      ["ip", 20, 0],
      ["recovery_email", 10, 0],
      ["recovery_ip", 20, 0],
      ["owner_cli", 5, 10],
    ] as const) {
      await tx`insert into otp_limits(scope,identifier,request_times,failure_times)
       values(${scope},${identifier},array_fill(now(),array[${requests}::int]),array_fill(now(),array[${failures}::int]))`;
      for (const column of ["request_times", "failure_times"]) {
        await assert.rejects(
          tx.savepoint(async (s) => {
            await s`update otp_limits set ${s(column)}=array_append(${s(column)},now())
         where identifier=${identifier} and scope=${scope}`;
          }),
          { code: "23514" },
        );
      }
    }
    for (const bad of [
      "array[[now()]]",
      "array[null::timestamptz]",
      "array['infinity'::timestamptz]",
      "array['-infinity'::timestamptz]",
      "array_fill(now(),array[1],array[0])",
    ]) {
      await invalid(
        `insert into otp_limits(scope,identifier,request_times) values('email',decode(repeat('af',32),'hex'),${bad})`,
      );
    }
    await invalid(
      "insert into otp_limits(scope,identifier) values('other',decode(repeat('af',32),'hex'))",
    );
    await invalid("insert into otp_limits(scope,identifier) values('ip','x')");
    for (const pair of ["'email',uuidv7(),null", "'email',null,now()", "'ip',uuidv7(),now()"]) {
      await invalid(
        `insert into otp_limits(identifier,scope,registration_verification_id,registration_expires_at)
         values(decode(repeat('af',32),'hex'),${pair})`,
      );
    }
    for (const deadline of ["now()", "now()+interval '300.000001 seconds'", "'infinity'"]) {
      await invalid(
        `insert into verifications(identifier,code_digest,kind,created_at,updated_at,expires_at) values(repeat('a',64),decode(repeat('af',32),'hex'),'registration',now(),now(),${deadline})`,
      );
    }
    for (const type of securityEvents.eventType.enumValues ?? []) {
      if (type !== "sign_out")
        await assert.rejects(
          tx.savepoint(async (s) => {
            await s`insert into security_events(event_type,outcome) values(${type},'unconfirmed')`;
          }),
          { code: "23514" },
        );
    }
    await invalid(
      "insert into security_events(event_type,outcome) values('registration_mode_change','success')",
    );
    await invalid(
      "insert into security_events(event_type,outcome,metadata) values('sign_out','success','{}')",
    );
    await invalid(
      "insert into security_events(event_type,outcome,ip_address) values('sign_in','success','10.0.0.0/8')",
    );
    await tx.rollback();
  });
});
