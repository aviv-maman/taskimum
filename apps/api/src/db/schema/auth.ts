import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  pgTable,
  smallint,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { binary, device, deviceChecks, id, instant, timestamps } from "../columns.ts";

export const users = pgTable(
  "users",
  {
    avatarUrl: text("avatar_url"),
    email: text().notNull().unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    id: id(),
    name: text().notNull(),
    ...timestamps(),
    // Drizzle Kit serializes the snapshot as JSON, which cannot encode a JS bigint.
    authVersion: bigint("auth_version", { mode: "bigint" }).notNull().default(sql`0`),
    lastLoginAt: instant("last_login_at"),
    onboardingCompletedAt: instant("onboarding_completed_at"),
  },
  () => [
    check("users_email", sql`email = lower(email) and octet_length(email) <= 254`),
    check("users_auth_version", sql`auth_version >= 0`),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    expiresAt: instant("expires_at").notNull(),
    id: id(),
    tokenDigest: binary("token_digest").notNull().unique(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ...device(),
    createdAt: instant("created_at").notNull(),
    updatedAt: instant("updated_at").notNull(),
  },
  (t) => [
    check("sessions_digest", sql`octet_length(token_digest) = 32`),
    ...deviceChecks("sessions"),
    index("sessions_user_id_idx").on(t.userId),
    index("sessions_expires_at_idx").on(t.expiresAt),
  ],
);

export const recoveryCodes = pgTable(
  "recovery_codes",
  {
    codeDigest: binary("code_digest").notNull(),
    createdAt: instant("created_at").notNull().defaultNow(),
    id: id(),
    slot: smallint().notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [
    check("recovery_codes_slot", sql`slot between 1 and 10`),
    check("recovery_codes_digest", sql`octet_length(code_digest) = 32`),
    unique().on(t.userId, t.slot),
    unique().on(t.userId, t.codeDigest),
  ],
);

const kinds = [
  "registration",
  "sign-in",
  "email-change-current",
  "email-change-new",
  "account-recovery",
  "owner-recovery",
] as const;

export const verifications = pgTable(
  "verifications",
  {
    addressChangeDigest: binary("address_change_digest"),
    authorizationExpiresAt: instant("authorization_expires_at"),
    authVersion: bigint("auth_version", { mode: "bigint" }),
    codeDigest: binary("code_digest").notNull(),
    createdAt: instant("created_at").notNull(),
    expiresAt: instant("expires_at").notNull(),
    failedAttempts: smallint("failed_attempts").notNull().default(0),
    id: id(),
    identifier: text().notNull().unique(),
    initiatingSessionId: uuid("initiating_session_id"),
    kind: text({ enum: kinds }).notNull(),
    recoveryCodeId: uuid("recovery_code_id"),
    updatedAt: instant("updated_at").notNull(),
    // Authorization snapshots must survive deletion of the original records.
    userId: uuid("user_id"),
  },
  (t) => [
    check("verifications_identifier", sql`identifier collate "C" ~ '^[0-9a-f]{64}$'`),
    check(
      "verifications_digest",
      sql`octet_length(code_digest) = 32 and
    (address_change_digest is null or octet_length(address_change_digest) = 32)`,
    ),
    check("verifications_attempts", sql`failed_attempts between 0 and 3`),
    check(
      "verifications_context",
      sql`kind in ('registration','sign-in','email-change-current','email-change-new','account-recovery','owner-recovery')
    and (user_id is not null) = (kind <> 'registration')
    and (auth_version is not null) = (kind <> 'registration')
    and (auth_version is null or auth_version >= 0)
    and (initiating_session_id is not null) = (kind in ('email-change-current','email-change-new'))
    and (recovery_code_id is not null) = (kind = 'account-recovery')
    and (address_change_digest is not null) = (kind not in ('registration','sign-in'))
    and (authorization_expires_at is not null) = (address_change_digest is not null)`,
    ),
    check(
      "verifications_deadlines",
      sql`isfinite(created_at) and isfinite(updated_at) and isfinite(expires_at)
    and updated_at >= created_at and expires_at > created_at
    and expires_at <= created_at + interval '300 seconds'
    and (authorization_expires_at is null or
      (isfinite(authorization_expires_at) and expires_at <= authorization_expires_at))`,
    ),
    index("verifications_expires_at_idx").on(t.expiresAt),
  ],
);

type Context = Pick<
  typeof verifications.$inferSelect,
  | "userId"
  | "authVersion"
  | "initiatingSessionId"
  | "recoveryCodeId"
  | "addressChangeDigest"
  | "authorizationExpiresAt"
>;
type Snapshot<K extends keyof Context> = {
  readonly [P in keyof Context]: P extends K ? NonNullable<Context[P]> : null;
};
type Account = "userId" | "authVersion";
type Change = Account | "addressChangeDigest" | "authorizationExpiresAt";
export type VerificationContext =
  | ({ kind: "registration" } & Snapshot<never>)
  | ({ kind: "sign-in" } & Snapshot<Account>)
  | ({ kind: "email-change-current" | "email-change-new" } & Snapshot<
      Change | "initiatingSessionId"
    >)
  | ({ kind: "account-recovery" } & Snapshot<Change | "recoveryCodeId">)
  | ({ kind: "owner-recovery" } & Snapshot<Change>);
