import assert from "node:assert/strict";
import { EnvironmentError, readEnv, testSettings } from "../../src/config/env.ts";
import { createDatabase } from "../../src/db/client.ts";
import { requestBudget } from "../../src/db/request.ts";
import { createOtpService } from "../../src/modules/auth/auth.service.ts";
import { initializeOwner } from "../../src/modules/auth/index.ts";
import { createSessionService } from "../../src/modules/auth/session.service.ts";
import { hasDisposableDatabase } from "./disposable.ts";
import { forceSlugCollision } from "./slug-collision.ts";

const env = readEnv(testSettings());
const db = createDatabase(env);
const other = createDatabase(env);
const pool = db.db.$client;

const budget = () => requestBudget(new AbortController().signal, 0);
const email = "owner@example.test";
let warnings = 0;

const warn = () => {
  warnings++;
};

try {
  await Promise.all([db.initialize(), other.initialize()]);
  assert(await hasDisposableDatabase(pool));
  assert.equal((await pool`select 1 from users limit 1`).length, 0);
  for (const value of [undefined, "invalid"]) {
    await assert.rejects(
      initializeOwner(db.db, { ...env, INITIAL_OWNER_EMAIL: value }, warn),
      EnvironmentError,
    );
  }
  const setup = {
    ...env,
    INITIAL_OWNER_EMAIL: "  OWNER@EXAMPLE.TEST ",
    INITIAL_REGISTRATION_MODE: "disabled" as const,
  };
  const messages: string[] = [];
  await forceSlugCollision(db.db, () =>
    assert.rejects(
      initializeOwner(db.db, setup, (message) => messages.push(message)),
      EnvironmentError,
    ),
  );
  assert.deepEqual(messages, ["Workspace slug collision"]);
  for (const table of ["users", "workspaces", "application_settings"]) {
    assert.equal((await pool`select 1 from ${pool(table)}`).length, 0);
  }
  await Promise.all([initializeOwner(db.db, setup, warn), initializeOwner(other.db, setup, warn)]);
  await initializeOwner(db.db, { ...env, INITIAL_OWNER_EMAIL: undefined }, warn);
  assert.equal(warnings, 0);
  await initializeOwner(
    db.db,
    { ...env, INITIAL_OWNER_EMAIL: "different@example.test", INITIAL_REGISTRATION_MODE: "open" },
    warn,
  );
  assert.equal(warnings, 1);
  const owners =
    await pool`select u.id from users u join application_settings a on a.owner_user_id=u.id
    join workspaces w on w.owner_user_id=u.id where not u.email_verified and u.email=${email}
    and u.name='User' and u.last_login_at is null and u.onboarding_completed_at is null
    and a.registration_mode='disabled' and w.time_zone='UTC' and w.name='Personal workspace'`;
  assert.equal(owners.length, 1);
  assert.equal((await pool`select id from sessions`).length, 0);
  const otp = createOtpService(db.db, env);
  assert(!(await otp.issue("nobody@example.test", "register", "192.0.2.190", budget())));
  const message = await otp.issue(email, "sign-in", "192.0.2.190", budget());
  assert(message?.kind === "sign-in");
  const proof = await otp.consume(email, "sign-in", message.code, budget());
  assert(proof?.kind === "sign-in");
  const session = await createSessionService(db.db).signIn(proof, {}, budget());
  assert(session?.metadata.user.owner);
  const [result] =
    await pool`select u.email_verified and u.last_login_at=s.created_at and u.updated_at=s.created_at as verified
    from users u join sessions s on s.user_id=u.id where u.id=${proof.userId}`;
  assert(result?.verified);
  process.stdout.write("Owner initialization, registration mode and first sign-in passed.\n");
} finally {
  await Promise.all([db.close(), other.close()]);
}
