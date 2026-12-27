import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { get } from "node:http";
import { isDeepStrictEqual } from "node:util";
import { test } from "@playwright/test";
import { buildApp } from "../../src/app.ts";
import { readEnv, testSettings } from "../../src/config/env.ts";
import { createDatabase } from "../../src/db/client.ts";
import { requestBudget } from "../../src/db/request.ts";
import { AuthUnavailable } from "../../src/modules/auth/auth.service.ts";
import { authEvents } from "../../src/modules/auth/security-events.ts";
import { lookupSession, sessionPresent } from "../../src/modules/auth/session.repository.ts";
import { sessionRoutes } from "../../src/modules/auth/session.routes.ts";
import { createSessionService } from "../../src/modules/auth/session.service.ts";
import { newSessionToken, readSessionCookie } from "../../src/modules/auth/session-cookie.ts";
import {
  lockIdentity,
  requireFresh,
  SessionRejected,
} from "../../src/modules/auth/session-guard.ts";
import { hasDisposableDatabase } from "./disposable.ts";
import { lostCommit } from "./lost-commit.ts";

const env = readEnv(testSettings());
const database = createDatabase(env);
const pool = database.db.$client;
const service = createSessionService(database.db);

const budget = () => requestBudget(new AbortController().signal, 0);
const path = "/api/v1/sessions/current";
const key = "taskimum.session_token=";

function isolated(operations = service, production = false) {
  const app = buildApp(env);
  app.register(sessionRoutes, {
    env: production ? { ...env, NODE_ENV: "production" } : env,
    events: authEvents(database.db, () => {}),
    fromNext: () => production,
    service: operations,
  });
  return app;
}

test.beforeAll(async () => {
  await database.initialize();
  test.skip(!(await hasDisposableDatabase(pool)), "Requires the isolated integration cluster");
});
test.afterAll(async () => {
  await database.close();
});

async function account() {
  const email = `${randomUUID()}@example.invalid`;
  const [row] = await pool<
    { id: string }[]
  >`insert into users(email,email_verified,name,auth_version)
    values (${email},true,'User',9007199254740993) returning id`;
  assert(row);
  return { authVersion: 9007199254740993n, email, kind: "sign-in", userId: row.id } as const;
}

test("session creation rechecks the original identity and commits sign-in timestamps together", async () => {
  const identity = await account();
  assert(!(await service.signIn({ ...identity, authVersion: 9007199254740992n }, {}, budget())));
  assert(!(await service.signIn({ ...identity, email: "changed@example.invalid" }, {}, budget())));
  const [before] = await pool`select last_login_at from users where id=${identity.userId}`;
  assert(before?.last_login_at === null);
  const [first, second] = await Promise.all([
    service.signIn(identity, {}, budget()),
    service.signIn({ ...identity }, {}, budget()),
  ]);
  assert(first && second && first.token !== second.token);
  assert(first.metadata.sessionId !== second.metadata.sessionId);
  const rows = await pool`select s.created_at=s.updated_at as initial,
    s.expires_at-s.created_at=interval '168 hours' as rolling,
    u.last_login_at=u.updated_at and u.updated_at=s.created_at as latest
    from sessions s join users u on u.id=s.user_id where u.id=${identity.userId}`;
  assert(
    rows.length === 2 && rows.every((r) => r.initial && r.rolling) && rows.some((r) => r.latest),
  );
  const token = readSessionCookie(env.APP_URL, key + first.token);
  assert(token);
  const [stored] =
    await pool`select token_digest, expires_at from sessions where id=${first.metadata.sessionId}`;
  assert(stored);
  assert(stored.token_digest.equals(token.digest));
  assert(new Date(stored.expires_at).getTime() === first.expiresAt.getTime());
  const lookup = await lookupSession(database.db, token.digest, budget());
  assert(lookup && !("tokenDigest" in lookup) && !("token_digest" in lookup));
  assert(!Object.values(lookup).some(Buffer.isBuffer));
  const app = isolated();

  const read = (value: string) => app.inject({ headers: { cookie: key + value }, url: path });
  try {
    const response = await read(first.token);
    assert.equal(response.statusCode, 200);
    assert(isDeepStrictEqual(response.json(), first.metadata));
    const active = await service.list(token.digest, budget());
    assert(active && active.length === 2);
    const list = await app.inject({
      headers: { cookie: key + first.token },
      url: "/api/v1/sessions",
    });
    assert.equal(list.statusCode, 200);
    const fields = [
      "browserFamily",
      "createdAt",
      "current",
      "expiresAt",
      "ipAddress",
      "osFamily",
      "sessionId",
    ];
    for (const row of active) assert.deepEqual(Object.keys(row).sort(), fields);
    assert.deepEqual(Object.keys(response.json()).sort(), ["renewAfter", "sessionId", "user"]);
    assert.deepEqual(Object.keys(response.json().user).sort(), [
      "email",
      "id",
      "name",
      "onboardingComplete",
      "owner",
    ]);
    assert(list.json().length === active.length);
    for (const row of list.json()) assert.deepEqual(Object.keys(row).sort(), fields);
    const other = readSessionCookie(env.APP_URL, key + second.token);
    assert(other);
    for (const { value, digest } of [token, other]) {
      for (const body of [response.body, list.body]) {
        assert(
          !body.includes(value) &&
            !body.includes(digest.toString("base64url")) &&
            !body.includes(digest.toString("hex")),
        );
      }
    }
    assert(!response.headers["set-cookie"] && response.headers["cache-control"] === "no-store");
    assert.equal((await read(token.digest.toString("base64url"))).statusCode, 401);
    await pool`delete from sessions where id=${first.metadata.sessionId}`;
    assert.equal((await read(first.token)).statusCode, 401);
    assert.equal((await read(second.token)).statusCode, 200);
  } finally {
    await app.close();
  }
});

test("a version change while waiting for the user lock blocks stale sign-in", async () => {
  const identity = await account();
  const other = createDatabase({ ...env, DATABASE_POOL_MAX: 1 });
  try {
    const [peer] = await other.db.$client`select pg_backend_pid() as pid`;
    assert(peer);
    let attempt: ReturnType<typeof service.signIn> | undefined;
    await pool.begin(async (tx) => {
      await tx`update users set auth_version=auth_version+1 where id=${identity.userId}`;
      attempt = createSessionService(other.db).signIn(identity, {}, budget());
      const deadline = performance.now() + 3000;
      for (;;) {
        const [waiting] = await tx`select 1
          where pg_backend_pid() = any(pg_blocking_pids(${peer.pid}::int))`;
        if (waiting) break;
        if (performance.now() > deadline) assert.fail("Expected sign-in to wait on the user");
        await tx`select pg_sleep(0.01)`;
      }
    });
    assert(attempt && !(await attempt));
    const rows = await pool`select 1 from sessions where user_id=${identity.userId}`;
    assert.equal(rows.length, 0);
  } finally {
    await other.close();
  }
});

test("neither session deadline can extend the other", async () => {
  const { userId } = await account();
  for (const [age, remaining, valid] of [
    [24, -1, false],
    [721, 12, false],
    [719, 12, true],
  ] as const) {
    const { digest } = newSessionToken();
    await pool`insert into sessions(user_id,token_digest,created_at,updated_at,expires_at)
      values (${userId},${digest},now()-${age}::int*interval '1 hour',now(),now()+${remaining}::int*interval '1 hour')`;
    const current = await service.current(digest, budget());
    assert.equal(Boolean(current), valid);
    if (current) assert.equal(current.renewAfter, null);
  }
});

test("a lost session commit never returns credentials or replays creation", async () => {
  const identity = await account();
  const fault = await lostCommit(env);
  try {
    await assert.rejects(
      createSessionService(fault.db).signIn(identity, {}, budget()),
      (error: unknown) => error instanceof AuthUnavailable && error.uncertain,
    );
    const rows = await pool`select id from sessions where user_id=${identity.userId}`;
    assert.equal(rows.length, 1);
  } finally {
    await fault.close();
  }
});

test("raw cookie checks precede lookup and outages keep the browser credential", async () => {
  let calls = 0;
  const app = isolated({
    ...service,
    async current() {
      calls++;
      throw new AuthUnavailable(false);
    },
  });
  const address = await app.listen({ host: "127.0.0.1", port: 0 });
  const first = key + newSessionToken().value;
  const second = key + newSessionToken().value;

  function read(fields: string[]) {
    return new Promise<number | undefined>((resolve, reject) => {
      const headers = [
        "Host",
        new URL(address).host,
        ...fields.flatMap((field) => ["Cookie", field]),
      ];
      get(address + path, { headers }, (response) => {
        response.resume();
        if (response.headers["set-cookie"]) reject(new Error("Unexpected cookie change"));
        response.on("end", () => resolve(response.statusCode));
      }).on("error", reject);
    });
  }
  try {
    for (const fields of [
      [],
      [`${key}invalid`],
      [first, first],
      [first, second],
      [second, first],
    ]) {
      assert.equal(await read(fields), 401);
      assert.equal(await read([fields.join("; ")]), 401);
    }
    assert.equal(calls, 0);
    assert.equal(await read(["other=1", first, "other=2"]), 503);
    assert.equal(calls, 1);
  } finally {
    await app.close();
  }
});

async function grant(identity: Awaited<ReturnType<typeof account>>, age = 26) {
  const token = newSessionToken();
  const [row] = await pool<
    { id: string }[]
  >`insert into sessions(user_id,token_digest,created_at,updated_at,expires_at)
    values (${identity.userId},${token.digest},now()-${age}::int*interval '1 hour',
    now()-${age}::int*interval '1 hour',now()+interval '140 hours') returning id`;
  assert(row);
  return { ...token, id: row.id };
}

test("renewal preserves the original device and address without recording any event", async () => {
  const identity = await account();
  const token = newSessionToken();
  await pool`insert into sessions(user_id,token_digest,created_at,updated_at,expires_at,ip_address,browser_family,os_family)
    values (${identity.userId},${token.digest},now()-interval '26 hours',now()-interval '26 hours',
      now()+interval '140 hours','2001:db8::9','Firefox','Linux')`;
  const app = isolated(service, true);
  const headers = {
    cookie: key + token.value,
    origin: env.APP_URL,
    "user-agent": "Windows NT Edg/9",
    "x-forwarded-for": "192.0.2.75",
    "x-taskimum-client-ip": "192.0.2.76",
  };
  try {
    const before = await pool`select count(*) from security_events`;
    for (const mode of ["renew", "cookie-only"]) {
      const result = await app.inject({
        headers,
        method: "POST",
        payload: { mode },
        url: `${path}/renew`,
      });
      assert.equal(result.statusCode, 200);
    }
    const [row] =
      await pool`select ip_address,browser_family,os_family,expires_at>now()+interval '160 hours' as extended
      from sessions where user_id=${identity.userId}`;
    assert(
      row?.extended &&
        row.ip_address === "2001:db8::9" &&
        row.browser_family === "Firefox" &&
        row.os_family === "Linux",
    );
    assert.deepEqual(await pool`select count(*) from security_events`, before);
  } finally {
    await app.close();
  }
});

test("authenticated sign-out leaves an unavailable address null despite forwarding headers", async () => {
  const app = isolated(service, true);
  try {
    for (const ip of [undefined, "", "invalid"]) {
      const identity = await account();
      const token = await grant(identity);
      const result = await app.inject({
        headers: {
          cookie: key + token.value,
          origin: env.APP_URL,
          "x-forwarded-for": "192.0.2.91",
          ...(ip === undefined ? {} : { "x-taskimum-client-ip": ip }),
        },
        method: "POST",
        payload: { confirmed: true },
        url: `${path}/sign-out`,
      });
      assert.equal(result.statusCode, 200);
      const events =
        await pool`select ip_address from security_events where user_id=${identity.userId} and event_type='sign_out' and outcome='success'`;
      assert(events.length === 1 && events[0]?.ip_address === null);
    }
  } finally {
    await app.close();
  }
});

test("concurrent renewal extends once and cookie recovery is read-only even under a lock", async () => {
  const identity = await account();
  const token = await grant(identity);

  const state = async () => {
    const [row] =
      await pool`select xmin::text as revision,created_at::text as created,expires_at=updated_at+interval '168 hours' as extended,
      expires_at=created_at+interval '720 hours' as capped from sessions where id=${token.id}`;
    assert(row);
    return row;
  };
  const before = await state();
  await pool.begin(async (tx) => {
    await tx`select id from sessions where id=${token.id} for update`;
    assert(await service.renew(token.digest, "cookie-only", budget()));
  });
  assert.deepEqual(await state(), before);
  const results = await Promise.all([
    service.renew(token.digest, "renew", budget()),
    service.renew(token.digest, "renew", budget()),
  ]);
  assert(results[0] && results[1] && results[0].renewAfter === results[1].renewAfter);
  const after = await state();
  assert(after.extended && before.created === after.created && after.revision !== before.revision);
  await service.renew(token.digest, "renew", budget());
  assert.deepEqual(await state(), after);
  const capped = await grant(identity, 650);
  await pool`update sessions set expires_at=now()+interval '1 hour' where id=${capped.id}`;
  assert.equal((await service.renew(capped.digest, "renew", budget()))?.renewAfter, null);
  const [row] =
    await pool`select expires_at=created_at+interval '720 hours' as capped from sessions where id=${capped.id}`;
  assert(row?.capped);
  assert.equal((await service.renew(capped.digest, "cookie-only", budget()))?.renewAfter, null);
});

test("session management isolates users, preserves the initiating cookie and revokes old proofs", async () => {
  const identity = await account();
  const initiator = await grant(identity);
  const other = await grant(identity);
  const stranger = await grant(await account());
  const app = isolated();
  const headers = { cookie: key + initiator.value, origin: env.APP_URL };

  const post = (suffix: string, payload: object = { confirmed: true }, origin = env.APP_URL) =>
    app.inject({
      headers: { ...headers, origin },
      method: "POST",
      payload,
      url: `/api/v1/sessions/${suffix}`,
    });
  try {
    const list = await app.inject({ headers, url: "/api/v1/sessions" });
    assert.equal(list.statusCode, 200);
    assert.equal(list.json().length, 2);
    assert(!list.body.includes(initiator.value) && !list.body.includes(stranger.id));
    for (const target of [initiator.id, stranger.id]) {
      const rejected = await post(`${target}/revoke`);
      assert.equal(rejected.statusCode, 404);
      assert(!rejected.headers["set-cookie"]);
      const [blocked] = await pool`select user_id, outcome from security_events
        where request_id=${rejected.json().requestId} and event_type='session_revoke'`;
      assert(blocked?.user_id === identity.userId && blocked.outcome === "blocked");
    }
    const removed = await post(`${other.id}/revoke`);
    assert.equal(removed.statusCode, 200);
    assert(!removed.headers["set-cookie"]);
    assert(!(await service.current(other.digest, budget())));
    const invalid = await post("current/sign-out", { confirmed: true }, "https://example.invalid");
    assert.equal(invalid.statusCode, 403);
    assert(!invalid.headers["set-cookie"]);
    const bad = await post("current/renew", { mode: "renew", sessionId: initiator.id });
    assert.equal(bad.statusCode, 400);
    assert(!bad.headers["set-cookie"]);
    const renewed = await post("current/renew", { mode: "renew" });
    assert.equal(renewed.statusCode, 200);
    assert.deepEqual(Object.keys(renewed.json()), ["renewAfter"]);
    const cookie = renewed.headers["set-cookie"];
    assert(typeof cookie === "string" && cookie.startsWith(key + initiator.value));
    const concurrent = await service.signIn(identity, {}, budget());
    assert(concurrent);
    const all = await post("sign-out-all");
    assert.equal(all.statusCode, 200);
    assert(String(all.headers["set-cookie"]).includes("Max-Age=0"));
    assert(!(await service.current(initiator.digest, budget())));
    assert(!(await service.renew(initiator.digest, "cookie-only", budget())));
    assert(!(await service.signIn(identity, {}, budget())));
    assert(await service.current(stranger.digest, budget()));
    const [row] =
      await pool`select auth_version::text as version,not exists(select 1 from sessions where user_id=${identity.userId}) as cleared
      from users where id=${identity.userId}`;
    assert(row?.cleared && row.version === "9007199254740994");
  } finally {
    await app.close();
  }
});

test("lost commit responses do not replay revocation or assert account-wide success", async () => {
  const identity = await account();
  const first = await grant(identity);
  const second = await grant(identity);
  const fault = await lostCommit(env);
  try {
    const interrupted = createSessionService(fault.db);
    await assert.rejects(
      interrupted.renew(first.digest, "renew", budget()),
      (error: unknown) => error instanceof AuthUnavailable && error.uncertain,
    );
    const one = await interrupted.revoke(first.digest, { kind: "current" }, budget());
    assert.equal(one?.outcome, "success");
    assert(!(await service.current(first.digest, budget())));
    const all = await interrupted.revoke(second.digest, { kind: "all" }, budget());
    assert.equal(all?.outcome, "unconfirmed");
    assert(!(await service.current(second.digest, budget())));
    const [row] =
      await pool`select auth_version::text as version from users where id=${identity.userId}`;
    assert.equal(row?.version, "9007199254740994");
  } finally {
    await fault.close();
  }
});

test("confirmed current sign-out performs no reconciliation and a delayed renewal cannot restore access", async () => {
  const token = await grant(await account());
  const result = await service.renew(token.digest, "renew", budget());
  assert(result);
  const b = budget();
  let lookups = 0;
  b.reconcile = async () => {
    lookups++;
    return undefined;
  };
  const removed = await service.revoke(token.digest, { kind: "current" }, b);
  assert.equal(removed?.outcome, "success");
  assert.equal(lookups, 0);
  assert(!(await service.current(token.digest, budget())));
  assert(!(await service.renew(token.digest, "renew", budget())));
});

test("reciprocal revocation serializes on the user and unknown outcomes stay inconclusive", async () => {
  const identity = await account();
  const a = await grant(identity);
  const b = await grant(identity);
  const attempts = await Promise.all([
    service.revoke(a.digest, { kind: "individual", target: b.id }, budget()),
    service.revoke(b.digest, { kind: "individual", target: a.id }, budget()),
  ]);
  assert.equal(attempts.filter((r) => r?.outcome === "success").length, 1);
  const remaining = await pool`select id from sessions where user_id=${identity.userId}`;
  assert.equal(remaining.length, 1);
  const fault = await lostCommit(env);
  try {
    const interrupted = createSessionService(fault.db);
    const token = await grant(identity);
    const unresolved = budget();
    unresolved.reconcile = async () => true;
    const result = await interrupted.revoke(token.digest, { kind: "current" }, unresolved);
    assert.equal(result?.outcome, "unconfirmed");
  } finally {
    await fault.close();
  }
});

test("revocation reconciliation distinguishes missing, active and expired sessions", async () => {
  const identity = await account();
  const active = await grant(identity);
  const capped = await grant(identity, 721);
  const expired = await grant(identity);
  await pool`update sessions set expires_at=clock_timestamp() where id=${expired.id}`;
  await pool.begin(async (tx) => {
    const [row] = await tx`select pg_backend_pid() as pid`;
    assert(row);

    const observe = (id: string) =>
      sessionPresent(database.db, row.pid, identity.userId, id, budget());
    assert.equal(await observe(active.id), true);
    assert.equal(await observe(capped.id), undefined);
    assert.equal(await observe(expired.id), undefined);
    assert.equal(await observe(randomUUID()), false);
  });
});

test("only a confirmed current-session failure reports an active session after local cleanup", async () => {
  const identity = await account();
  const token = await grant(identity);
  const app = isolated({
    ...service,
    async revoke() {
      return { outcome: "failure", userId: identity.userId } as const;
    },
  });
  try {
    const response = await app.inject({
      headers: { cookie: key + token.value, origin: env.APP_URL },
      method: "POST",
      payload: { confirmed: true },
      url: `${path}/sign-out`,
    });
    assert.equal(response.statusCode, 503);
    assert.equal(response.json().code, "SESSION_STILL_ACTIVE");
    assert(String(response.headers["set-cookie"]).includes("Max-Age=0"));
    assert(!response.body.includes(token.value));
    const [event] =
      await pool`select outcome, user_id from security_events where request_id=${response.json().requestId}`;
    assert.equal(event?.outcome, "failure");
    assert.equal(event.user_id, identity.userId);
  } finally {
    await app.close();
  }
});

test("only current sign-out records an unconfirmed outcome during an outage", async () => {
  const app = isolated({
    ...service,
    async revoke() {
      throw new AuthUnavailable(false);
    },
  });
  const token = newSessionToken();
  const headers = { cookie: key + token.value, origin: env.APP_URL };
  try {
    for (const suffix of ["current/sign-out", "sign-out-all"]) {
      const response = await app.inject({
        headers,
        method: "POST",
        payload: { confirmed: true },
        url: `/api/v1/sessions/${suffix}`,
      });
      assert.equal(response.statusCode, 503);
      assert.equal(response.json().code, "SERVICE_UNAVAILABLE");
      assert(String(response.headers["set-cookie"]).includes("Max-Age=0"));
      assert(!response.body.includes(token.value));
      const rows =
        await pool`select event_type,outcome,user_id from security_events where request_id=${response.json().requestId}`;
      if (suffix === "current/sign-out") {
        assert.equal(rows.length, 1);
        assert(
          rows[0]?.event_type === "sign_out" &&
            rows[0].outcome === "unconfirmed" &&
            rows[0].user_id === null,
        );
      } else assert.equal(rows.length, 0);
    }
  } finally {
    await app.close();
  }
});

test("two attempts can replace a session at most once and cannot restore a revoked credential", async () => {
  const identity = await account();
  const initial = await grant(identity);
  const original = await service.authenticate(initial.digest, initial.id, budget());
  const results = await Promise.allSettled([
    service.replace(original, identity, {}, budget()),
    service.replace(original, identity, {}, budget()),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert(!(await service.current(initial.digest, budget())));
  const rows = await pool`select id from sessions where user_id=${identity.userId}`;
  assert.equal(rows.length, 1);
  const stale = await grant(identity);
  const interrupted = await service.authenticate(stale.digest, stale.id, budget());
  await service.revoke(stale.digest, { kind: "current" }, budget());
  await assert.rejects(service.replace(interrupted, identity, {}, budget()), /Session rejected/);
  assert(!(await service.current(stale.digest, budget())));
});

test("freshness is sampled after locking and a renewal cannot restore it", async () => {
  const identity = await account();
  for (const seconds of [899, 900]) {
    const token = newSessionToken();
    await pool`insert into sessions(user_id,token_digest,created_at,updated_at,expires_at)
      values (${identity.userId},${token.digest},now()-${seconds}::int*interval '1 second',now(),now()+interval '1 hour')`;
    const session = await service.authenticate(token.digest, undefined, budget());

    const check = async () =>
      database.db.transaction(async (tx) => {
        const locked = await lockIdentity(tx, session, budget());
        requireFresh(locked.fresh);
      });
    if (seconds < 900) {
      await check();
      await pool.begin(async (tx) => {
        await tx`select id from sessions where id=${session.sessionId} for update`;
        const result = assert.rejects(check(), SessionRejected);
        await tx`select pg_sleep(1.1)`;
        await tx.rollback();
        await result;
      });
    }
    assert(await service.renew(token.digest, "renew", budget()));
    await assert.rejects(
      check(),
      (error: unknown) =>
        error instanceof SessionRejected && error.code === "REAUTHENTICATION_REQUIRED",
    );
  }
});
