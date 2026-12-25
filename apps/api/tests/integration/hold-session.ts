import assert from "node:assert/strict";
import { once } from "node:events";
import { readEnv, testSettings } from "../../src/config/env.ts";
import { createDatabase } from "../../src/db/client.ts";
import { hasDisposableDatabase } from "./disposable.ts";

async function hold() {
  const database = createDatabase(
    readEnv({ ...testSettings(), APP_URL: "http://test.taskimum.localhost:3100" }),
  );
  try {
    await database.initialize();
    const pool = database.db.$client;
    assert(await hasDisposableDatabase(pool));
    const [id] = await once(process, "message");
    assert(typeof id === "string");
    await pool.begin(async (tx) => {
      const [session] = await tx`select id from sessions where id=${id} for update`;
      assert(session);
      const released = once(process, "disconnect", { signal: AbortSignal.timeout(15000) });
      process.send?.("locked");
      await released;
    });
  } finally {
    await database.close();
  }
}
hold().catch(() => {
  process.exitCode = 1;
  if (process.connected) process.disconnect?.();
});
