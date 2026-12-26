import assert from "node:assert/strict";
import { createPersonalWorkspace } from "../../src/modules/workspaces/index.ts";
import { hasDisposableDatabase } from "./disposable.ts";
import { recoveryFixture } from "./recovery-fixture.ts";

async function prepare() {
  assert(process.send && process.env.NODE_ENV === "test");
  const { database, grant, service, budget, pool } = recoveryFixture();
  try {
    await database.initialize();
    assert(await hasDisposableDatabase(pool));
    const first = await grant();
    const { context } = first;
    await database.db.transaction((tx) =>
      createPersonalWorkspace(tx, context.userId, "UTC", budget()),
    );
    const codes = await service.write(context, { kind: "issue" }, budget());
    await service.confirm(context, codes.setVersion, budget());
    // Use the normal rolling lifetime so renewal tests control when renewal becomes due.
    const older = process.argv[2] === "older" ? await grant(context.userId, 960) : undefined;
    await pool`update sessions set expires_at=created_at+interval '168 hours' where user_id=${context.userId}`;
    process.send({
      current: first.headers.cookie.split("=")[1],
      email: context.email,
      older: older?.headers.cookie.split("=")[1],
    });
  } finally {
    await database.close();
  }
}

prepare().catch(() => {
  process.exitCode = 1;
});
