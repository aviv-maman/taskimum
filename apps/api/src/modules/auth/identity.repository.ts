import { and, eq, getTableColumns, sql } from "drizzle-orm";
import { applicationSettings } from "../../db/schema/application-settings.ts";
import { sessions, users, verifications } from "../../db/schema/auth.ts";
import { type Budget, repository } from "./auth.repository.ts";
import type { StoredIdentity } from "./identity-otp.ts";
import { accountKey, type IdentityKind } from "./otp.ts";
import type { SessionDatabase } from "./session.repository.ts";

type Transaction = Parameters<Budget["beforeStatement"]>[0];
type Scope = Parameters<typeof accountKey>[1];

export async function ownerAddress(db: SessionDatabase): Promise<string> {
  const [owner] = await db
    .select({ email: users.email })
    .from(users)
    .innerJoin(applicationSettings, eq(applicationSettings.ownerUserId, users.id));
  if (!owner) throw new Error("Missing owner");

  return owner.email;
}

export async function lockAccounting(
  tx: Transaction,
  budget: Budget,
  secret: Buffer,
  addresses: string[],
  recovery?: { email: string; ip: string },
  client?: { ip: string | null },
): Promise<(name: string) => { id: string; key: Buffer }> {
  const store = repository(tx, budget);
  const required: { scope: Scope; subject: string; group: number }[] = [...new Set(addresses)].map(
    (subject) => ({ group: 0, scope: "email", subject }),
  );
  if (recovery)
    required.push(
      { group: 0, scope: "recovery_email", subject: recovery.email },
      { group: 1, scope: "recovery_ip", subject: recovery.ip },
    );
  if (client)
    required.push({
      group: 1,
      scope: client.ip === null ? "owner_cli" : "ip",
      subject: client.ip ?? "installation",
    });
  const ordered = required
    .map((item) => ({ ...item, key: accountKey(secret, item.scope, item.subject) }))
    .sort((a, b) => a.group - b.group || a.key.compare(b.key) || (a.scope < b.scope ? -1 : 1));
  const rows = new Map<string, { id: string; key: Buffer }>();
  for (const { scope, key, subject } of ordered)
    rows.set(scope === "email" ? subject : scope, { ...(await store.lock(scope, key)), key });

  return (name: string) => {
    const row = rows.get(name);
    if (!row) throw new Error("Missing accounting lock");

    return row;
  };
}

export async function lockVerification(
  tx: Transaction,
  budget: Budget,
  identifier: string,
  kind: IdentityKind,
): Promise<StoredIdentity | undefined> {
  await budget.beforeStatement(tx);
  const [row] = await tx
    .select({
      ...getTableColumns(verifications),
      micros: sql<string>`(extract(epoch from authorization_expires_at)*1000000)::bigint::text`,
    })
    .from(verifications)
    .where(eq(verifications.identifier, identifier))
    .for("update");
  if (!row) return;
  const { userId, authVersion, addressChangeDigest, authorizationExpiresAt } = row;
  if (
    row.kind !== kind ||
    !userId ||
    authVersion === null ||
    !addressChangeDigest ||
    !authorizationExpiresAt
  )
    throw new Error("Invalid identity verification");

  return { ...row, addressChangeDigest, authorizationExpiresAt, authVersion, kind, userId };
}

export async function deadline(
  tx: Transaction,
  budget: Budget,
  stamp: string,
  sessionId: string | null,
  previous?: string,
): Promise<{ authorizationExpiresAt: string; micros: string; validMs: number } | undefined> {
  await budget.beforeStatement(tx);
  const [row] = await tx.execute<{
    authorizationExpiresAt: string;
    micros: string;
    validMs: number;
  }>(sql`
 with input as (select ${stamp}::timestamptz as t),
 limits as (select t,least(coalesce(${previous ?? null}::timestamptz,t+interval '900 seconds'),
  (select least(created_at+interval '900 seconds',expires_at,created_at+interval '720 hours') from sessions where id=${sessionId}::uuid)) as end_at from input)
 select end_at::text as "authorizationExpiresAt",(extract(epoch from end_at)*1000000)::bigint::text as micros,
 floor(extract(epoch from least(end_at-t, interval '300 seconds'))*1000)::int as "validMs" from limits where t<end_at`);

  return row;
}

export async function insertVerification(
  tx: Transaction,
  budget: Budget,
  record: StoredIdentity,
  stamp: string,
): Promise<void> {
  const { micros, ...proof } = record;
  await budget.beforeStatement(tx);
  const [row] = await tx
    .insert(verifications)
    .values({
      ...proof,
      createdAt: stamp,
      expiresAt: sql`least(${stamp}::timestamptz+interval '300 seconds',${proof.authorizationExpiresAt}::timestamptz)`,
      updatedAt: stamp,
    })
    .returning({
      id: verifications.id,
      stored: sql<string>`(extract(epoch from authorization_expires_at)*1000000)::bigint::text`,
    });
  if (row?.id !== proof.id || row.stored !== micros)
    throw new Error("Invalid verification deadline");
}

export async function changeAddress(
  tx: Transaction,
  budget: Budget,
  id: string,
  original: string,
  replacement: string,
  expiresAt: string,
): Promise<boolean> {
  await budget.beforeStatement(tx);
  const [result] = await tx
    .update(users)
    .set({ email: replacement, emailVerified: true, updatedAt: sql`clock_timestamp()` })
    .where(
      and(
        eq(users.id, id),
        eq(users.email, original),
        sql`clock_timestamp()<${expiresAt}::timestamptz`,
      ),
    )
    .returning({ id: users.id });

  return result !== undefined;
}

export async function lockAllSessions(
  tx: Transaction,
  budget: Budget,
  userId: string,
): Promise<void> {
  await budget.beforeStatement(tx);
  await tx
    .select({ id: sessions.id })
    .from(sessions)
    .where(eq(sessions.userId, userId))
    .orderBy(sessions.id)
    .for("update");
}
