import type { Sql } from "postgres";

type CleanupSchedule = { drain(): Promise<void>; start(): void; stop(): void };

export async function cleanup(
  pool: Sql,
  retentionDays: number,
  acquired: () => void = () => {},
): Promise<"completed" | "skipped"> {
  const connection = await pool.reserve();
  const deadline = performance.now() + 4_000;

  function remaining(): number {
    const ms = Math.floor(deadline - performance.now()) - 100;
    if (ms <= 0) throw new Error("Cleanup budget exhausted");

    return ms;
  }

  async function before(): Promise<void> {
    const limit = Math.min(3_000, remaining());
    await connection`select set_config('statement_timeout', ${String(limit)}, true)`;
    remaining();
  }
  try {
    acquired();
    await connection`begin isolation level read committed`;
    await connection`set local lock_timeout='500ms'`;
    await before();
    const [lock] = await connection`select pg_try_advisory_xact_lock(1,2) as held`;
    if (!lock?.held) {
      await connection`rollback`;

      return "skipped";
    }
    await before();
    // Recompute from the locked version. An issuer can refresh histories during a lock wait.
    await connection`with locked as materialized (
      select * from otp_limits
      where registration_expires_at <= statement_timestamp()
        or cardinality(request_times)+cardinality(failure_times)=0 and registration_expires_at is null
        or statement_timestamp()-interval '15 minutes' >= any(request_times)
        or statement_timestamp()-interval '15 minutes' >= any(failure_times)
      order by case when scope in ('email','recovery_email') then 0 else 1 end, identifier, scope collate "C"
      for update
    ), pruned as materialized (
      select id, array(select t from unnest(request_times) t where t>statement_timestamp()-interval '15 minutes') as requests,
        array(select t from unnest(failure_times) t where t>statement_timestamp()-interval '15 minutes') as failures,
        registration_expires_at>clock_timestamp() as keep
      from locked
    ), removed as (
      delete from otp_limits o using pruned p where o.id=p.id and p.keep is not true
        and cardinality(p.requests)+cardinality(p.failures)=0
    )
    update otp_limits o set request_times=p.requests, failure_times=p.failures,
      registration_verification_id=case when p.keep then o.registration_verification_id end,
      registration_expires_at=case when p.keep then o.registration_expires_at end
      from pruned p where o.id=p.id and (p.keep or cardinality(p.requests)+cardinality(p.failures)>0)`;
    await before();
    await connection`delete from verifications where coalesce(authorization_expires_at,expires_at)<=statement_timestamp()`;
    await before();
    await connection`delete from sessions where id in (
      select id from sessions where expires_at<=statement_timestamp()
        or created_at<=statement_timestamp()-interval '720 hours' order by id for update
    )`;
    await before();
    await connection`delete from security_events where created_at<=statement_timestamp()-${retentionDays}::int*interval '24 hours'`;
    remaining();
    await connection`commit`;

    return "completed";
  } catch (error) {
    await connection`rollback`.catch(() => undefined);
    throw error;
  } finally {
    connection.release();
  }
}

type Logger = {
  info(fields: object, message: string): void;
  error(fields: object, message: string): void;
};

export function cleanupSchedule(
  run: (acquired: () => void) => Promise<string>,
  log: Logger,
  every: (tick: () => void, ms: number) => NodeJS.Timeout = setInterval,
): CleanupSchedule {
  let timer: NodeJS.Timeout | undefined;
  let active: Promise<void> | undefined;

  async function execute(): Promise<void> {
    const start = performance.now();
    let acquired: number | undefined;

    const timings = (): { durationMs: number; poolWaitMs: number } => {
      const end = performance.now();

      return {
        durationMs: Math.round(end - start),
        poolWaitMs: Math.round((acquired ?? end) - start),
      };
    };
    try {
      const outcome = await run(() => {
        acquired = performance.now();
      });
      log.info({ ...timings(), outcome }, "Scheduled cleanup");
    } catch {
      log.error(timings(), "Scheduled cleanup failed");
    } finally {
      active = undefined;
    }
  }

  function tick(): void {
    if (timer && !active) active = execute();
  }

  return {
    async drain(): Promise<void> {
      await active;
    },
    start(): void {
      if (timer) return;
      timer = every(tick, 86_400_000);
      tick();
    },
    stop(): void {
      clearInterval(timer);
      timer = undefined;
    },
  };
}
