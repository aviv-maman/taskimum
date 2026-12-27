import assert from "node:assert/strict";
import { createOtpService } from "../../src/modules/auth/auth.service.ts";
import { accountKey } from "../../src/modules/auth/otp.ts";
import { createPersonalWorkspace } from "../../src/modules/workspaces/index.ts";
import { hasDisposableDatabase } from "./disposable.ts";
import { recoveryFixture } from "./recovery-fixture.ts";

async function prepare() {
  assert(process.send && process.env.NODE_ENV === "test");
  const { database, grant, service, sessions, budget, pool, env } = recoveryFixture();
  try {
    await database.initialize();
    assert(await hasDisposableDatabase(pool));
    if (process.argv[2] === "owner") {
      const [owner] = await pool`select owner_user_id from application_settings`;
      assert(owner);
      const age = 960;
      const stale = await grant(owner.owner_user_id, age);
      const { email } = stale.context;
      const key = accountKey(env.OTP_RATE_LIMIT_SECRET, "email", email);
      // Age only the owner's original sign-in in both histories along with the stale session.
      const ip = accountKey(env.OTP_RATE_LIMIT_SECRET, "ip", "127.0.0.1");
      const aged = await pool`with login as (
        select request_times[1] as stamp from otp_limits where scope='email' and identifier=${key}
      ) update otp_limits set request_times=array_replace(request_times,login.stamp,
        login.stamp-${age}::int*interval '1 second') from login
        where ((scope='email' and identifier=${key}) or (scope='ip' and identifier=${ip}))
          and login.stamp=any(request_times) returning id`;
      assert.equal(aged.length, 2);
      process.send({ current: stale.headers.cookie.split("=")[1], email });
      return;
    }
    const first = await grant();
    const { context } = first;
    await database.db.transaction((tx) =>
      createPersonalWorkspace(tx, context.userId, "UTC", budget()),
    );
    const codes = await service.write(context, { kind: "issue" }, budget());
    const onboarding = process.argv[2] === "onboarding";
    if (!onboarding) await service.confirm(context, codes.setVersion, budget());
    if (process.argv[2] === "devices") {
      const other = await sessions.signIn(
        { ...context, kind: "sign-in" },
        { browserFamily: "Safari", ipAddress: "2001:db8::7", osFamily: "iOS" },
        budget(),
      );
      assert(other);
    }
    if (process.argv[2] === "repair" || process.argv[2] === "stale-repair")
      await pool`delete from recovery_codes where user_id=${context.userId} and slot=2`;
    // Use the normal rolling lifetime so renewal tests control when renewal becomes due.
    const older =
      onboarding || process.argv[2] === "older" || process.argv[2] === "stale-repair"
        ? await grant(context.userId, 960)
        : undefined;
    await pool`update sessions set expires_at=created_at+interval '168 hours' where user_id=${context.userId}`;
    // Issue in the disposable fixture's own IP budget. Verification still rotates the real session.
    const proof =
      older && process.argv[2] === "stale-repair"
        ? await createOtpService(database.db, env).issue(
            context.email,
            older.context,
            "192.0.2.186",
            budget(),
          )
        : undefined;
    process.send({
      code: proof?.code,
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
