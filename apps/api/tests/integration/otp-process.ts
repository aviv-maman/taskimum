import assert from "node:assert/strict";
import { readEnv, testSettings } from "../../src/config/env.ts";
import { createDatabase } from "../../src/db/client.ts";
import { requestBudget } from "../../src/db/request.ts";
import { createOtpService, Throttled } from "../../src/modules/auth/auth.service.ts";
import { hasDisposableDatabase } from "./disposable.ts";

const env = readEnv(testSettings());
const database = createDatabase(env);
try {
  await database.initialize();
  assert(await hasDisposableDatabase(database.db.$client));
  const service = createOtpService(database.db, env);
  const email = process.argv[2];
  assert(email?.endsWith("@example.invalid") && email);
  try {
    await service.issue(
      email,
      "register",
      "192.0.2.233",
      requestBudget(new AbortController().signal, 0),
    );
    process.stdout.write("admitted");
  } catch (error) {
    if (!(error instanceof Throttled)) throw error;
    process.stdout.write("blocked");
  }
} finally {
  await database.close();
}
