import { and, eq, isNull, sql } from "drizzle-orm";
import { applicationSettings } from "../../db/schema/application-settings.ts";
import { recoveryCodes, users } from "../../db/schema/auth.ts";
import type { Budget } from "./auth.repository.ts";
import { classifyCodes, generateCodes } from "./recovery-codes.ts";

type Transaction = Parameters<Budget["beforeStatement"]>[0];

export async function lockOwner(tx: Transaction, budget: Budget): Promise<string> {
  await budget.beforeStatement(tx);
  const [settings] = await tx
    .select({ id: applicationSettings.ownerUserId })
    .from(applicationSettings)
    .where(eq(applicationSettings.id, 1))
    .for("share");
  if (!settings) throw new Error("Missing application settings");

  return settings.id;
}

export async function lockCodes(
  tx: Transaction,
  userId: string,
  budget: Budget,
): Promise<
  {
    codeDigest: Buffer<ArrayBufferLike>;
    createdAt: string;
    id: string;
    slot: number;
    userId: string;
  }[]
> {
  await budget.beforeStatement(tx);

  return tx
    .select()
    .from(recoveryCodes)
    .where(eq(recoveryCodes.userId, userId))
    .orderBy(recoveryCodes.id)
    .for("update");
}

export async function invalidateCodes(
  tx: Transaction,
  userId: string,
  budget: Budget,
): Promise<void> {
  await budget.beforeStatement(tx);
  await tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId));
}

export type IssuedCodes = { codes: string[]; setVersion: string };

export async function issueCodes(
  tx: Transaction,
  userId: string,
  budget: Budget,
): Promise<IssuedCodes> {
  const generated = generateCodes(userId);
  await budget.beforeStatement(tx);
  const rows = await tx
    .insert(recoveryCodes)
    .values(generated.map((item) => item.record))
    .returning();
  const result = classifyCodes(userId, true, rows);
  if (
    result.status !== "complete" ||
    !rows.every((row) => generated[row.slot - 1]?.record.codeDigest.equals(row.codeDigest))
  )
    throw new Error("Invalid recovery set");

  return { codes: generated.map((item) => item.code), setVersion: result.setVersion };
}

export async function completeOnboarding(
  tx: Transaction,
  userId: string,
  budget: Budget,
): Promise<void> {
  await budget.beforeStatement(tx);
  const stamp = sql`now()`;
  await tx
    .update(users)
    .set({ onboardingCompletedAt: stamp, updatedAt: stamp })
    .where(and(eq(users.id, userId), isNull(users.onboardingCompletedAt)));
}

export async function saveName(
  tx: Transaction,
  userId: string,
  name: string,
  budget: Budget,
): Promise<void> {
  await budget.beforeStatement(tx);
  await tx
    .update(users)
    .set({ name, updatedAt: sql`statement_timestamp()` })
    .where(eq(users.id, userId));
}
