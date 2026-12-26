import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "@playwright/test";
import { buildApi, buildApp, buildInfo } from "../../src/app.ts";
import { createDatabase } from "../../src/db/client.ts";
import { registerAuthentication } from "../../src/modules/auth/index.ts";
import { workspaceRoutes } from "../../src/modules/workspaces/index.ts";
import { createWorkspaceService } from "../../src/modules/workspaces/workspaces.service.ts";
import { recoveryFixture } from "./recovery-fixture.ts";

const { budget, database, env, grant, pool, prepareRecovery } = recoveryFixture();
const app = buildApp(env);
const auth = registerAuthentication(app, database.db, env, () => false, buildInfo(env));
const service = createWorkspaceService(database.db);

app.register(workspaceRoutes, { auth, db: database.db });
test.beforeAll(prepareRecovery);
test.afterAll(async () => {
  await app.close();
  await database.close();
});

async function workspace(id?: string) {
  const session = await grant(id, 960);
  const slug = `ws-${randomBytes(12).toString("hex")}`;
  const userId = session.context.userId;
  await pool`update users set onboarding_completed_at=now() where id=${userId}`;
  await pool`insert into workspaces(owner_user_id,slug,name,time_zone) values(${userId},${slug},'Personal workspace','UTC')`;
  return { ...session, slug, userId };
}

test("workspace access requires completed onboarding and rechecks authorization before conflicts", async () => {
  const pending = await grant();
  await assert.rejects(auth.authenticate(pending.headers.cookie, budget()), { code: "FORBIDDEN" });
  const first = await workspace();
  const other = await workspace();
  const b = budget();
  const actor = await auth.authenticate(first.headers.cookie, b);
  const stale = { name: { original: "stale", value: "attempt" } };
  assert.equal((await service.read(actor, b))?.slug, first.slug);
  assert.equal(await service.read(actor, b, other.slug), undefined);
  assert.equal(await service.save(actor, b, other.slug, stale), undefined);
  await pool`delete from sessions where id=${first.context.sessionId}`;
  await assert.rejects(service.save(actor, b, first.slug, stale), { code: "UNAUTHORIZED" });
});

test("a session expiring while the workspace is locked cannot inspect conflicts or write", async () => {
  const first = await workspace();
  const b = budget();
  const actor = await auth.authenticate(first.headers.cookie, b);
  await pool`update sessions set expires_at=clock_timestamp()+interval '1 second' where id=${first.context.sessionId}`;
  const locked = Promise.withResolvers<void>();
  const lock = actor.lock;
  actor.lock = async (tx) => {
    await lock(tx);
    locked.resolve();
  };
  let result: Promise<void> | undefined;
  await pool.begin(async (tx) => {
    await tx`select 1 from workspaces where slug=${first.slug} for update`;
    result = assert.rejects(
      service.save(actor, b, first.slug, { name: { original: "stale", value: "attempt" } }),
      { code: "UNAUTHORIZED" },
    );
    await locked.promise;
    await tx`select pg_sleep(1.1)`;
  });
  await result;
});

const base = "/api/v1/workspaces/";
const personal = `${base}personal`;

function get(cookie: string, url = personal) {
  return app.inject({ headers: { cookie }, url });
}

function save(
  { headers, slug }: Awaited<ReturnType<typeof workspace>>,
  payload: object,
  target = slug,
) {
  return app.inject({ headers, method: "PATCH", payload, url: base + target });
}

test("workspace endpoints conceal foreign rows even from the application owner", async () => {
  const [row] = await pool<{ id: string }[]>`select owner_user_id as id from application_settings`;
  assert(row);
  await pool`update users set email_verified=true where id=${row.id}`;
  const accounts = [await workspace(row.id), await workspace(), await workspace()];
  const stale = { name: { original: "outdated", value: "attempt" } };
  for (const account of accounts) {
    const {
      slug,
      headers: { cookie },
    } = account;
    const expected = { name: "Personal workspace", slug, timeZone: "UTC" };
    for (const url of [personal, base + slug]) {
      const response = await get(cookie, url);
      assert.equal(response.statusCode, 200);
      assert.deepEqual(response.json(), expected);
      assert.equal(response.headers["cache-control"], "no-store");
      assert.equal((await get(cookie, `${url}?owner=1`)).statusCode, 400);
    }
    for (const other of accounts) {
      if (account === other) continue;
      const absent = `${base}ws-${"0".repeat(24)}`;
      const hidden = await get(cookie, absent);
      assert.equal(hidden.statusCode, 404);
      for (const response of [
        await get(cookie, base + other.slug),
        await save(account, stale, other.slug),
      ]) {
        assert.equal(response.statusCode, 404);
        assert.deepEqual(
          { ...response.json<Record<string, unknown>>(), requestId: null },
          { ...hidden.json<Record<string, unknown>>(), requestId: null },
        );
      }
    }
    assert.equal(
      (await save(account, { name: { original: expected.name, value: "Updated" } })).statusCode,
      200,
    );
  }
});

test("workspace requests enforce session, onboarding and origin without invalidating a missing workspace session", async () => {
  assert.equal((await app.inject({ url: personal })).statusCode, 401);
  const { headers, context } = await grant();
  assert.equal((await get(headers.cookie)).statusCode, 403);
  await pool`update users set onboarding_completed_at=now() where id=${context.userId}`;
  assert.equal((await get(headers.cookie)).statusCode, 500);
  assert.equal((await get(headers.cookie, "/api/v1/sessions/current")).statusCode, 200);
  assert.equal(
    (await pool`select 1 from workspaces where owner_user_id=${context.userId}`).length,
    0,
  );
  const account = await workspace();
  const change = { timeZone: { original: "UTC", value: "Asia/Jerusalem" } };
  assert.equal(
    (
      await save(
        { ...account, headers: { ...account.headers, origin: "https://other.invalid" } },
        change,
      )
    ).statusCode,
    403,
  );
  await pool`update sessions set expires_at=now() where id=${account.context.sessionId}`;
  assert.equal((await save(account, change)).statusCode, 401);
  await pool`delete from sessions where id=${context.sessionId}`;
  assert.equal((await get(headers.cookie)).statusCode, 401);
});

test("settings validate strict pairs, preserve no-op timestamps and reject stale changes atomically", async () => {
  const account = await workspace();
  const {
    headers: { cookie },
    slug,
  } = account;
  const original = "Personal workspace";
  const name = { original, value: "  Renamed  " };
  const timeZone = { original: "UTC", value: "Asia/Jerusalem" };
  for (const target of ["bad", `ws-${"A".repeat(24)}`, `${slug}?query=1`]) {
    assert.equal((await get(cookie, base + target)).statusCode, 400);
    assert.equal((await save(account, { name }, target)).statusCode, 400);
  }
  for (const payload of [
    {},
    { name: null },
    { name: { value: "test" } },
    { name, slug },
    { name: { ...name, id: 1 } },
    ...["unknown", "+02", "+0200", "+02:00"].map((value) => ({
      name,
      timeZone: { ...timeZone, value },
    })),
    ...["", " ", "a".repeat(101), "a\n", "\tx", "x\u2028", "\u0000abc"].map((value) => ({
      name: { original, value },
      timeZone,
    })),
  ]) {
    assert.equal((await save(account, payload)).statusCode, 400);
  }

  const stamp = async () =>
    (
      await pool`select id,created_at::text,updated_at::text,xmin::text from workspaces where slug=${slug}`
    )[0];
  const before = await stamp();
  const same = await save(account, { name: { original, value: ` ${original}` } });
  assert.equal(same.statusCode, 200);
  assert.deepEqual(await stamp(), before);
  assert.deepEqual(same.json(), { name: original, slug, timeZone: "UTC" });
  const results = await Promise.all([save(account, { name }), save(account, { timeZone })]);
  assert(results.every((r) => r.statusCode === 200));
  const current = { name: "Renamed", slug, timeZone: timeZone.value };
  assert(
    results.some((r) => r.json().name === current.name && r.json().timeZone === current.timeZone),
  );
  const conflict = await save(account, { name, timeZone });
  assert.equal(conflict.statusCode, 409);
  assert.equal(conflict.json().code, "CONFLICT");
  assert.deepEqual(
    conflict.json().errors,
    ["name", "timeZone"].map((field) => ({ code: "FIELD_CONFLICT", field })),
  );
  assert.equal(
    (await save(account, { name, timeZone: { original: timeZone.value, value: "UTC" } }))
      .statusCode,
    409,
  );
  assert.deepEqual((await get(cookie, base + slug)).json(), current);
  assert.equal(
    (await save(account, { timeZone: { original: timeZone.value, value: "Etc/GMT+2" } })).json()
      .timeZone,
    "Etc/GMT+2",
  );
});

test("unavailable authentication fails closed for workspace reads and updates", async () => {
  const account = await workspace();
  const unavailable = buildApi(
    env,
    createDatabase({ ...env, connection: { ...env.connection, port: 1 } }),
  );
  try {
    const url = base + account.slug;
    const headers = account.headers;
    assert.equal((await unavailable.inject({ headers, url })).statusCode, 503);
    assert.equal(
      (
        await unavailable.inject({
          headers,
          method: "PATCH",
          payload: { name: { original: "old", value: "new" } },
          url,
        })
      ).statusCode,
      503,
    );
  } finally {
    await unavailable.close();
  }
});

test("revoking before or after a save respects the identity locks", async () => {
  for (const first of ["revoke", "save"]) {
    const account = await workspace();
    const b = budget();
    const actor = await auth.authenticate(account.headers.cookie, b);
    const change = { name: { original: "Personal workspace", value: "Saved" } };

    const revoke = () => pool`delete from sessions where id=${account.context.sessionId}`.execute();
    const write = () => service.save(actor, b, account.slug, change);
    if (first === "revoke") {
      let rejected: Promise<void> | undefined;
      await pool.begin(async (tx) => {
        await tx`delete from sessions where id=${account.context.sessionId}`;
        rejected = assert.rejects(write(), { code: "UNAUTHORIZED" });
        await tx`select pg_sleep(0.05)`;
      });
      await rejected;
    } else {
      const locked = Promise.withResolvers<void>();
      const proceed = Promise.withResolvers<void>();
      const recheck = actor.recheck;
      actor.recheck = async (tx) => {
        locked.resolve();
        await proceed.promise;
        await recheck(tx);
      };
      const saving = write();
      await locked.promise;
      const revocation = revoke();
      proceed.resolve();
      await Promise.all([saving, revocation]);
    }
    const [row] = await pool`select name from workspaces where slug=${account.slug}`;
    assert.equal(row?.name, first === "save" ? "Saved" : "Personal workspace");
    assert.equal((await get(account.headers.cookie)).statusCode, 401);
  }
});
