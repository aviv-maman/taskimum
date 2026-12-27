import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "@playwright/test";
import { readEnv, testSettings } from "../../src/config/env.ts";
import { createDatabase } from "../../src/db/client.ts";
import { requestBudget } from "../../src/db/request.ts";
import { createRecoveryService } from "../../src/modules/auth/recovery.service.ts";
import { createSessionService } from "../../src/modules/auth/session.service.ts";
import { newSessionToken } from "../../src/modules/auth/session-cookie.ts";
import { hasDisposableDatabase } from "./disposable.ts";

export function recoveryFixture() {
  const env = readEnv(testSettings());
  const database = createDatabase(env);
  const pool = database.db.$client;
  const sessions = createSessionService(database.db);

  const budget = () => requestBudget(new AbortController().signal, 0);
  const service = createRecoveryService(database.db, () => {});

  async function user() {
    const email = `${randomUUID()}@example.invalid`;
    const [row] = await pool<
      { id: string }[]
    >`insert into users(email,email_verified,name) values(${email},true,'User') returning id`;
    assert(row);
    return row.id;
  }

  async function grant(id?: string, age = 0) {
    const userId = id ?? (await user());
    const token = newSessionToken();
    await pool`insert into sessions(user_id,token_digest,created_at,updated_at,expires_at) values(${userId},${token.digest},now()-${age}::int*interval '1 second',now(),now()+interval '1 hour')`;
    const context = await sessions.authenticate(token.digest, undefined, budget());
    return {
      context,
      form: { expectedSessionId: context.sessionId },
      headers: { cookie: `taskimum.session_token=${token.value}`, origin: env.APP_URL },
    };
  }

  async function records(userId: string) {
    return pool<
      { id: string; userId: string; slot: number; codeDigest: Buffer }[]
    >`select id,user_id as "userId",slot,code_digest as "codeDigest" from recovery_codes where user_id=${userId}`;
  }

  async function damagedAccount() {
    const account = await grant();
    const { context } = account;
    const first = await service.write(context, { kind: "issue" }, budget());
    await service.confirm(context, first.setVersion, budget());
    // Preserve slot 1 so stale regeneration has the right version but an incomplete set.
    await pool`delete from recovery_codes where user_id=${context.userId} and slot=2`;
    const rows = await records(context.userId);
    assert(rows.length === 9 && rows.some((row) => row.slot === 1 && row.id === first.setVersion));

    return { ...account, first };
  }

  async function prepareRecovery() {
    await database.initialize();
    test.skip(!(await hasDisposableDatabase(pool)), "Requires the isolated integration cluster");
    const [row] = await pool`select id from application_settings`;
    if (!row)
      await pool`insert into application_settings(owner_user_id,registration_mode) values(${await user()},'open')`;
  }

  return {
    budget,
    damagedAccount,
    database,
    env,
    grant,
    pool,
    prepareRecovery,
    records,
    service,
    sessions,
  };
}
