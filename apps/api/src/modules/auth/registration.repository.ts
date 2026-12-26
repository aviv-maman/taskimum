import { and, eq, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { applicationSettings } from "../../db/schema/application-settings.ts";
import { users } from "../../db/schema/auth.ts";
import { otpLimits } from "../../db/schema/otp-limits.ts";
import { workspaces } from "../../db/schema/workspaces.ts";
import type { Budget } from "./auth.repository.ts";

type RegistrationStore = {
  clearMarker(key: Buffer): Promise<void>;
  insertOwner(email: string): Promise<{ authVersion: bigint; userId: string } | undefined>;
  register(
    key: Buffer,
    verificationId: string,
    email: string,
  ): Promise<{ authVersion: bigint; userId: string } | undefined>;
  saveOwner(userId: string, mode: "open" | "disabled"): Promise<void>;
  setupState(): Promise<{ email: string | null; workspace: string | null } | undefined>;
};

type Transaction = Parameters<Budget["beforeStatement"]>[0];

export async function registrationAvailable(db: PostgresJsDatabase): Promise<boolean> {
  const [row] = await db
    .select({ mode: applicationSettings.registrationMode })
    .from(applicationSettings)
    .where(eq(applicationSettings.id, 1));

  return row?.mode === "open";
}

export function registrationStore(tx: Transaction, budget: Budget): RegistrationStore {
  const before = (): Promise<void> => budget.beforeStatement(tx);

  return {
    async clearMarker(key: Buffer): Promise<void> {
      await before();
      await tx
        .update(otpLimits)
        .set({ registrationExpiresAt: null, registrationVerificationId: null })
        .where(and(eq(otpLimits.scope, "email"), eq(otpLimits.identifier, key)));
    },
    async insertOwner(email: string): Promise<{ authVersion: bigint; userId: string } | undefined> {
      await before();
      const [user] = await tx
        .insert(users)
        .values({ email, emailVerified: false, name: "User" })
        .onConflictDoNothing({ target: users.email })
        .returning({ authVersion: users.authVersion, userId: users.id });

      return user;
    },
    async register(
      key: Buffer,
      verificationId: string,
      email: string,
    ): Promise<{ authVersion: bigint; userId: string } | undefined> {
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
      if (!address) return;
      await before();
      const [row] = await tx
        .select({ mode: applicationSettings.registrationMode })
        .from(applicationSettings)
        .where(eq(applicationSettings.id, 1))
        .for("share");
      if (row?.mode !== "open") return;
      // Either lock may have used the remaining handoff time. Check at the insert itself.
      await before();
      const [user] = await tx.execute<{ userId: string; authVersion: string }>(sql`
        insert into users(email,email_verified,name)
        select ${email},true,'User' from otp_limits
        where id=${address.id} and registration_verification_id=${verificationId}
          and registration_expires_at > clock_timestamp()
        on conflict (email) do nothing returning id as "userId", auth_version::text as "authVersion"`);

      return user && { authVersion: BigInt(user.authVersion), userId: user.userId };
    },
    async saveOwner(userId: string, mode: "open" | "disabled"): Promise<void> {
      await before();
      // The application role may insert only these two columns.
      await tx.execute(sql`insert into application_settings(owner_user_id,registration_mode)
        values(${userId},${mode})`);
    },
    async setupState(): Promise<{ email: string | null; workspace: string | null } | undefined> {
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
