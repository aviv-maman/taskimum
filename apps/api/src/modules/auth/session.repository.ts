import { and, eq, inArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { Sql } from "postgres";
import { applicationSettings } from "../../db/schema/application-settings.ts";
import { sessions, users } from "../../db/schema/auth.ts";
import type { Budget } from "./auth.repository.ts";

type SessionTiming = { id: string; fresh: boolean; stamp: string };

export type Account = {
  authVersion: bigint;
  email: string;
  emailVerified: boolean;
  id: string;
  name: string;
  onboardingComplete: boolean;
  owner: boolean;
};

type Transaction = Parameters<Budget["beforeStatement"]>[0];
export type SessionDatabase = PostgresJsDatabase & { $client: Sql };
export type Device = Pick<typeof sessions.$inferInsert, "browserFamily" | "osFamily" | "ipAddress">;

const ownerMatch = eq(applicationSettings.ownerUserId, users.id);
const account = {
  authVersion: users.authVersion,
  email: users.email,
  emailVerified: users.emailVerified,
  id: users.id,
  name: users.name,
  onboardingComplete: sql<boolean>`${users.onboardingCompletedAt} is not null`,
  owner: sql<boolean>`${applicationSettings.ownerUserId} is not null`,
};
const absolute = sql`${sessions.createdAt} + interval '720 hours'`;
const deadline = sql`least(${sessions.expiresAt}, ${absolute})`;
const timing = {
  expiresAt: sql<string>`(${deadline})::text`,
  renewAfter: sql<string | null>`case when ${sessions.expiresAt} < ${absolute}
    then to_char((${sessions.expiresAt} - interval '144 hours') at time zone 'UTC',
      'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') end`,
  sessionId: sessions.id,
};

export async function activeSessions(
  db: PostgresJsDatabase,
  userId: string,
  sessionId: string,
  budget: Budget,
): Promise<
  | {
      browserFamily: string | null;
      ipAddress: string | null;
      osFamily: string | null;
      sessionId: string;
      createdAt: string;
      current: boolean;
      expiresAt: string;
    }[]
  | undefined
> {
  budget.check();
  const rows = await db
    .select({
      browserFamily: sessions.browserFamily,
      createdAt: sessions.createdAt,
      expiresAt: timing.expiresAt,
      ipAddress: sessions.ipAddress,
      osFamily: sessions.osFamily,
      sessionId: sessions.id,
    })
    .from(sessions)
    .where(and(eq(sessions.userId, userId), sql`clock_timestamp() < ${deadline}`))
    .orderBy(sessions.id);
  budget.check();
  if (!rows.some((row) => row.sessionId === sessionId)) return;

  return rows.map((row) => ({
    ...row,
    createdAt: new Date(row.createdAt).toISOString(),
    current: row.sessionId === sessionId,
    expiresAt: new Date(row.expiresAt).toISOString(),
  }));
}

export async function lockSessions(
  tx: Transaction,
  userId: string,
  ids: string[],
  budget: Budget,
): Promise<SessionTiming[]> {
  await budget.beforeStatement(tx);
  await tx
    .select({ id: sessions.id })
    .from(sessions)
    .where(and(eq(sessions.userId, userId), inArray(sessions.id, ids)))
    .orderBy(sessions.id)
    .for("update");

  return sessionTiming(tx, userId, ids, budget);
}

export async function sessionTiming(
  tx: Transaction,
  userId: string,
  ids: string[],
  budget: Budget,
): Promise<SessionTiming[]> {
  await budget.beforeStatement(tx);

  return tx.execute<{
    id: string;
    fresh: boolean;
    stamp: string;
  }>(sql`with sample as materialized (select clock_timestamp() as t)
    select id,t::text as stamp,t < created_at + interval '900 seconds' as fresh from sessions,sample
    where user_id=${userId} and ${inArray(sessions.id, ids)} and t < ${deadline}`);
}

export async function extendSession(
  tx: Transaction,
  digest: Buffer,
  budget: Budget,
): Promise<{ expiresAt: string; renewAfter: string | null; sessionId: string } | undefined> {
  await budget.beforeStatement(tx);
  const [locked] = await tx
    .select({ id: sessions.id })
    .from(sessions)
    .where(eq(sessions.tokenDigest, digest))
    .for("update");
  if (!locked) return;
  await budget.beforeStatement(tx);
  const [sample] = await tx.execute<{ stamp: string }>(
    sql`select clock_timestamp()::text as stamp`,
  );
  if (!sample) throw new Error("Missing renewal time");
  const now = sql`${sample.stamp}::timestamptz`;
  const proposed = sql`least(${now} + interval '168 hours',${absolute})`;
  await budget.beforeStatement(tx);
  const [current] = await tx
    .select({
      ...timing,
      due: sql<boolean>`${now} >= ${sessions.expiresAt} - interval '144 hours' and ${proposed} > ${deadline}`,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(eq(sessions.id, locked.id), eq(users.emailVerified, true), sql`${now} < ${deadline}`),
    );
  if (!current?.due) return current;
  await budget.beforeStatement(tx);
  const [updated] = await tx
    .update(sessions)
    .set({ expiresAt: proposed, updatedAt: sample.stamp })
    .where(eq(sessions.id, locked.id))
    .returning(timing);
  if (!updated) throw new Error("Session renewal failed");

  return updated;
}

export async function deleteSession(
  tx: Transaction,
  userId: string,
  id: string,
  budget: Budget,
): Promise<boolean> {
  await budget.beforeStatement(tx);
  const rows = await tx
    .delete(sessions)
    .where(and(eq(sessions.userId, userId), eq(sessions.id, id)))
    .returning({ id: sessions.id });

  return rows.length === 1;
}

export async function discardUndelivered(
  db: SessionDatabase,
  userId: string,
  sessionId: string,
  budget: Budget,
): Promise<void> {
  const pool = db.$client;
  const available = budget.remaining() - pool.options.cancel_timeout * 1000;
  if (available <= 0 || budget.signal.aborted) return;
  const stop = AbortSignal.any([budget.signal, AbortSignal.timeout(available)]);
  await pool`delete from sessions where id=${sessionId} and user_id=${userId}`.signal(stop);
}

export async function revokeAccount(
  tx: Transaction,
  userId: string,
  budget: Budget,
): Promise<void> {
  await budget.beforeStatement(tx);
  const [updated] = await tx
    .update(users)
    .set({ authVersion: sql`${users.authVersion}+1` })
    .where(eq(users.id, userId))
    .returning({ id: users.id });
  if (!updated) throw new Error("Account revocation failed");
  await budget.beforeStatement(tx);
  await tx.delete(sessions).where(eq(sessions.userId, userId));
}

export async function connectionId(tx: Transaction, budget: Budget): Promise<number> {
  await budget.beforeStatement(tx);
  const [row] = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
  if (!row) throw new Error("Missing database connection");

  return row.pid;
}

export function sessionPresent(
  db: SessionDatabase,
  pid: number,
  userId: string,
  id: string,
  budget: Budget,
): Promise<boolean | undefined> {
  const pool = db.$client;

  return budget.reconcile(
    pool,
    pid,
    pool`select case when s.id is null then false
      when u.email_verified and clock_timestamp() < least(s.expires_at, s.created_at + interval '720 hours')
      then true end
      from (select 1) probe left join sessions s on s.id=${id} and s.user_id=${userId}
      left join users u on u.id=s.user_id`,
    "nullable-boolean",
  );
}

export async function lookupSession(
  db: PostgresJsDatabase,
  digest: Buffer,
  budget: Budget,
): Promise<
  (Account & { expiresAt: string; renewAfter: string | null; sessionId: string }) | undefined
> {
  budget.check();
  const [row] = await db
    .select({ ...timing, ...account })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .leftJoin(applicationSettings, ownerMatch)
    .where(
      and(
        eq(sessions.tokenDigest, digest),
        eq(users.emailVerified, true),
        sql`clock_timestamp() < ${deadline}`,
      ),
    );
  budget.check();

  return row;
}

export async function lockAccount(
  tx: Transaction,
  userId: string,
  budget: Budget,
): Promise<Account | undefined> {
  await budget.beforeStatement(tx);
  const [user] = await tx
    .select(account)
    .from(users)
    .leftJoin(applicationSettings, ownerMatch)
    .where(eq(users.id, userId))
    .for("update", { of: users });

  return user;
}

export async function insertSession(
  tx: Transaction,
  userId: string,
  digest: Buffer,
  device: Device,
  budget: Budget,
  lockedAt?: string,
): Promise<{ expiresAt: string; renewAfter: string | null; sessionId: string; stamp: string }> {
  let stamp = lockedAt;
  if (!stamp) {
    await budget.beforeStatement(tx);
    const [sample] = await tx.execute<{ stamp: string }>(
      sql`select clock_timestamp()::text as stamp`,
    );
    if (!sample) throw new Error("Missing session timestamp");
    stamp = sample.stamp;
  }
  await budget.beforeStatement(tx);
  const [session] = await tx
    .insert(sessions)
    .values({
      ...device,
      createdAt: stamp,
      expiresAt: sql`${stamp}::timestamptz + interval '168 hours'`,
      tokenDigest: digest,
      updatedAt: stamp,
      userId,
    })
    .returning(timing);
  if (!session) throw new Error("Session insert failed");

  return { ...session, stamp };
}

export async function recordLogin(
  tx: Transaction,
  userId: string,
  stamp: string,
  budget: Budget,
): Promise<void> {
  await budget.beforeStatement(tx);
  const [updated] = await tx
    .update(users)
    .set({ emailVerified: true, lastLoginAt: stamp, updatedAt: stamp })
    .where(eq(users.id, userId))
    .returning({ id: users.id });
  if (!updated) throw new Error("Sign-in update failed");
}
