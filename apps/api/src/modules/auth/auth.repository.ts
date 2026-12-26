import { and, eq, lt, sql } from "drizzle-orm";
import { type requestBudget, statementFailure } from "../../db/request.ts";
import { applicationSettings } from "../../db/schema/application-settings.ts";
import { users, verifications } from "../../db/schema/auth.ts";
import type { accountKey, StoredProof } from "./otp.ts";

type OtpRepository = {
  account(email: string): Promise<{ authVersion: bigint; userId: string } | undefined>;
  chargeFailure(
    addressId: string,
    stamp: string,
    verificationId: string | undefined,
  ): Promise<void>;
  chargeRequests(
    addressId: string,
    ipId: string,
    stamp: string,
    marker?: string | null,
  ): Promise<void>;
  consume(id: string): Promise<boolean>;
  consumeRegistration(id: string, addressId: string, eligible: boolean): Promise<boolean>;
  current(identifier: string): Promise<StoredProof | undefined>;
  insertEligible(proof: StoredProof | undefined, stamp: string): Promise<void>;
  lock(
    scope: Parameters<typeof accountKey>[1],
    key: Buffer,
  ): Promise<{ id: string; marker: string | null }>;
  registrationOpen(): Promise<boolean>;
  remove(id: string): Promise<void>;
  window(
    addressId: string,
    ipId?: string,
    failurePeer?: string,
  ): Promise<{ stamp: string; wait: number; id: string }>;
};

export type Budget = ReturnType<typeof requestBudget>;
type Transaction = Parameters<Budget["beforeStatement"]>[0];

function one<T>(rows: readonly T[]): NonNullable<T> {
  const row = rows[0];
  if (rows.length !== 1 || !row) throw new Error("Expected one row");

  return row;
}

export function repository(tx: Transaction, budget: Budget): OtpRepository {
  const before = (): Promise<void> => budget.beforeStatement(tx);

  return {
    async account(email: string): Promise<{ authVersion: bigint; userId: string } | undefined> {
      await before();
      const [account] = await tx
        .select({ authVersion: users.authVersion, userId: users.id })
        .from(users)
        .where(eq(users.email, email));

      return account;
    },
    async chargeFailure(
      addressId: string,
      stamp: string,
      verificationId: string | undefined,
    ): Promise<void> {
      if (verificationId) {
        await before();
        await tx
          .update(verifications)
          .set({ failedAttempts: sql`failed_attempts+1`, updatedAt: sql`clock_timestamp()` })
          .where(
            and(
              eq(verifications.id, verificationId),
              lt(verifications.failedAttempts, 3),
              sql`clock_timestamp()<expires_at`,
            ),
          );
      }
      await before();
      one(
        await tx.execute(sql`
          update otp_limits set failure_times = array(
            select x from unnest(failure_times) x
            where x > ${stamp}::timestamptz - interval '15 minutes'
          ) || array[${stamp}::timestamptz]
          where id = ${addressId} returning id`),
      );
    },
    async chargeRequests(
      addressId: string,
      ipId: string,
      stamp: string,
      marker?: string | null,
    ): Promise<void> {
      await before();
      // Identity challenges charge the same histories without replacing a registration.
      const registration =
        marker === undefined
          ? sql``
          : sql`,
        registration_verification_id = case when scope = 'email' then ${marker}::uuid end,
        registration_expires_at = case when scope = 'email' and ${marker}::uuid is not null
          then ${stamp}::timestamptz + interval '300 seconds' end`;
      const rows = await tx.execute(sql`
        update otp_limits set request_times = array(
          select x from unnest(request_times) x
          where x > ${stamp}::timestamptz - interval '15 minutes'
        ) || array[${stamp}::timestamptz]${registration}
        where id in (${addressId}::uuid, ${ipId}::uuid) returning id`);
      if (rows.length !== 2) throw new Error("Incomplete OTP accounting");
    },
    async consume(id: string): Promise<boolean> {
      await before();
      const deleted = await tx
        .delete(verifications)
        .where(
          and(
            eq(verifications.id, id),
            lt(verifications.failedAttempts, 3),
            sql`clock_timestamp()<expires_at`,
          ),
        )
        .returning({ id: verifications.id });

      return deleted.length === 1;
    },
    async consumeRegistration(id: string, addressId: string, eligible: boolean): Promise<boolean> {
      await before();
      const rows = await tx.execute(sql`
        with spent as (
          delete from verifications where id=${id} and kind='registration'
            and failed_attempts < 3 and expires_at > clock_timestamp()
          returning id, clock_timestamp() as consumed
        )
        update otp_limits set
          registration_verification_id = case when ${eligible} then spent.id end,
          registration_expires_at = case when ${eligible} then spent.consumed + interval '45 seconds' end
        from spent where otp_limits.id=${addressId} and registration_verification_id=spent.id
        returning spent.id`);

      return rows.length === 1;
    },
    async current(identifier: string): Promise<StoredProof | undefined> {
      await before();
      const [row] = await tx
        .select()
        .from(verifications)
        .where(eq(verifications.identifier, identifier))
        .for("update");
      if (!row) return;
      const { id, kind, userId, authVersion, codeDigest } = row;
      if (
        row.initiatingSessionId === null &&
        row.recoveryCodeId === null &&
        row.addressChangeDigest === null &&
        row.authorizationExpiresAt === null &&
        Buffer.isBuffer(codeDigest) &&
        codeDigest.length === 32
      ) {
        if (kind === "registration" && userId === null && authVersion === null)
          return { authVersion, codeDigest, id, identifier, kind, userId };
        if (kind === "sign-in" && userId !== null && authVersion !== null && authVersion >= 0n)
          return { authVersion, codeDigest, id, identifier, kind, userId };
      }
      throw new Error("Invalid verification state");
    },
    async insertEligible(proof: StoredProof | undefined, stamp: string): Promise<void> {
      // Keep the same round trip for suppressed requests without storing a dummy code.
      await before();
      const rows = await tx.execute(sql`
        insert into verifications(id,identifier,kind,user_id,auth_version,code_digest,created_at,updated_at,expires_at)
        select ${proof?.id ?? null}::uuid, ${proof?.identifier ?? null}, ${proof?.kind ?? null},
               ${proof?.userId ?? null}::uuid, ${proof?.authVersion?.toString() ?? null}::bigint,
               ${proof?.codeDigest ?? null}::bytea, t, t, t + interval '300 seconds'
        from (select ${stamp}::timestamptz as t) as issuance
        where ${proof !== undefined}::boolean returning id`);
      if (rows.length !== (proof ? 1 : 0)) throw new Error("Unexpected verification count");
    },
    async lock(
      scope: Parameters<typeof accountKey>[1],
      key: Buffer,
    ): Promise<{ id: string; marker: string | null }> {
      await before();

      return one(
        await tx.execute<{
          id: string;
          marker: string | null;
        }>(sql`
          insert into otp_limits(scope, identifier) values(${scope}, ${key})
          on conflict(scope, identifier) do select for update
          returning id, registration_verification_id as marker`),
      );
    },
    async registrationOpen(): Promise<boolean> {
      // Postgres.js rethrows the original error only after rolling back its savepoint.
      // A different error means recovery itself failed. Never continue on that connection.
      let lookupError: unknown;
      await before();
      try {
        return await tx.transaction(async (nested) => {
          await budget.beforeStatement(nested);
          try {
            const [settings] = await nested
              .select({ mode: applicationSettings.registrationMode })
              .from(applicationSettings)
              .where(eq(applicationSettings.id, 1));

            return settings?.mode === "open";
          } catch (error) {
            lookupError = error;
            throw error;
          }
        });
      } catch (error) {
        if (!lookupError || error !== lookupError || statementFailure(error) !== "unknown")
          throw error;
        await before();
        await tx.execute(sql`select 1`);

        return false;
      }
    },
    async remove(id: string): Promise<void> {
      await before();
      one(
        await tx
          .delete(verifications)
          .where(eq(verifications.id, id))
          .returning({ id: verifications.id }),
      );
    },
    async window(
      addressId: string,
      ipId?: string,
      failurePeer?: string,
    ): Promise<{ stamp: string; wait: number; id: string }> {
      // Issuance checks IP and email limits. Consumption checks only failed attempts by email.
      const issuing = ipId !== undefined;
      const history = issuing ? sql`request_times` : sql`failure_times`;
      await before();

      return one(
        await tx.execute<{ stamp: string; wait: number; id: string }>(sql`
          with sample as materialized (select clock_timestamp() as t),
          histories as (
            select scope, t, case when scope in ('ip','recovery_ip') then 20 when scope='recovery_email' then 10 else ${issuing ? 5 : 10}::int end as maximum,
              array(select x from unnest(${history}) x
                    where x > t - interval '15 minutes' order by x) as times
            from otp_limits cross join sample
            where id in (${addressId}::uuid, ${ipId ?? failurePeer ?? null}::uuid)
          )
          select t::text as stamp, uuidv7() as id,
            ceil(extract(epoch from greatest(interval '0',
              max(case when scope='email' and ${issuing}::boolean
                       then times[cardinality(times)] + interval '60 seconds' - t end),
              max(case when cardinality(times) >= maximum
                       then times[1] + interval '15 minutes' - t end)
            )))::integer as wait
          from histories group by t`),
      );
    },
  };
}
