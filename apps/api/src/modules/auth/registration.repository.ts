import { and, eq, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { applicationSettings } from "../../db/schema/application-settings.ts";
import { users } from "../../db/schema/auth.ts";
import { otpLimits } from "../../db/schema/otp-limits.ts";
import { workspaces } from "../../db/schema/workspaces.ts";
import type { Budget } from "./auth.repository.ts";

type Transaction = Parameters<Budget["beforeStatement"]>[0];

export async function registrationAvailable(db: PostgresJsDatabase) {
  const [row] = await db
    .select({ mode: applicationSettings.registrationMode })
    .from(applicationSettings)
    .where(eq(applicationSettings.id, 1));
  return row?.mode === "open";
}

export function registrationStore(tx: Transaction, budget: Budget) {
  const before = () => budget.beforeStatement(tx);
  return {
    async clearMarker(key: Buffer) {
      await before();
      await tx
        .update(otpLimits)
        .set({ registrationVerificationId: null })
        .where(and(eq(otpLimits.scope, "email"), eq(otpLimits.identifier, key)));
    },
    async eligible(key: Buffer, verificationId: string) {
      await before();
      const [address] = await tx
        .select({ id: otpLimits.id })
        .from(otpLimits)
        .where(
          and(
            eq(otpLimits.scope, "email"),
            eq(otpLimits.identifier, key),
            eq(otpLimits.registrationVerificationId, verificationId),
          ),
        )
        .for("update");
      if (!address) return false;
      await before();
      const [row] = await tx
        .select({ mode: applicationSettings.registrationMode })
        .from(applicationSettings)
        .where(eq(applicationSettings.id, 1))
        .for("share");
      return row?.mode === "open";
    },
    async insertUser(email: string, emailVerified: boolean) {
      await before();
      const [user] = await tx
        .insert(users)
        .values({ email, emailVerified, name: "User" })
        .onConflictDoNothing({ target: users.email })
        .returning({ authVersion: users.authVersion, userId: users.id });
      return user;
    },
    async insertWorkspace(userId: string, slug: string, timeZone: string) {
      await before();
      await tx
        .insert(workspaces)
        .values({ name: "Personal workspace", ownerUserId: userId, slug, timeZone });
    },
    async saveOwner(userId: string, mode: "open" | "disabled") {
      await before();
      // The application role may insert only these two columns.
      await tx.execute(sql`insert into application_settings(owner_user_id,registration_mode)
        values(${userId},${mode})`);
    },
    async setupState() {
      await before();
      await tx.execute(sql`select pg_advisory_xact_lock(1,1)`);
      await before();
      const [owner] = await tx
        .select({ email: users.email, workspace: workspaces.id })
        .from(applicationSettings)
        .leftJoin(users, eq(users.id, applicationSettings.ownerUserId))
        .leftJoin(workspaces, eq(workspaces.ownerUserId, applicationSettings.ownerUserId))
        .where(eq(applicationSettings.id, 1));
      if (owner) return owner;
      await before();
      const [existing] = await tx.select({ id: users.id }).from(users).limit(1);
      if (existing) throw new Error("Missing application settings");
      return undefined;
    },
  };
}
