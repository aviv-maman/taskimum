import assert from "node:assert/strict";
import { readEnv } from "../../src/config/env.ts";
import { createDatabase } from "../../src/db/client.ts";
import { initializeOwner } from "../../src/modules/auth/index.ts";
import { hasDisposableDatabase } from "./disposable.ts";

async function prepare() {
  assert(process.env.NODE_ENV === "test");
  const env = readEnv();
  assert(env.NODE_ENV === "test" && env.INITIAL_OWNER_EMAIL === "owner@example.test");
  assert(env.INITIAL_REGISTRATION_MODE === "open");
  const database = createDatabase(env);
  const pool = database.db.$client;
  try {
    await database.initialize();
    assert(await hasDisposableDatabase(pool));
    const [fixture] = await pool`select current_setting('server_version_num')::int / 10000 = 19
      and not exists (select from users) and not exists (select from application_settings) as ready`;
    assert(fixture?.ready);
    await initializeOwner(database.db, env, () => assert.fail());
    const [owner] = await pool`select u.email = 'owner@example.test' and not u.email_verified
      and a.registration_mode = 'open' as ready from application_settings a
      join users u on u.id = a.owner_user_id`;
    assert(owner?.ready);
  } finally {
    await database.close();
  }
}

prepare().catch(() => {
  process.stderr.write(
    "Browser tests require a fresh disposable PostgreSQL 19 fixture with synthetic owner and open registration.\n",
  );
  process.exitCode = 1;
});
