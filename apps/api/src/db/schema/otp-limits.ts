import { sql } from "drizzle-orm";
import { type CheckBuilder, check, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { binary, id, instant } from "../columns.ts";

// array_position requires a single dimension. CASE prevents evaluation on malformed input.
function history(name: "request_times" | "failure_times"): CheckBuilder {
  const column = sql.identifier(name);

  return check(
    `otp_limits_${name}`,
    sql`case
    when cardinality(${column}) = 0 then true
    when array_ndims(${column}) = 1 and array_lower(${column},1) = 1 then
      array_position(${column}, null) is null
      and array_position(${column}, 'infinity'::timestamptz) is null
      and array_position(${column}, '-infinity'::timestamptz) is null
    else false end`,
  );
}

export const otpLimits = pgTable(
  "otp_limits",
  {
    failureTimes: instant("failure_times").array().notNull().default(sql`'{}'`),
    id: id(),
    identifier: binary("identifier").notNull(),
    registrationExpiresAt: instant("registration_expires_at"),
    registrationVerificationId: uuid("registration_verification_id"),
    requestTimes: instant("request_times").array().notNull().default(sql`'{}'`),
    scope: text({ enum: ["email", "ip", "recovery_email", "recovery_ip", "owner_cli"] }).notNull(),
  },
  (t) => [
    unique().on(t.scope, t.identifier),
    check("otp_limits_identifier", sql`octet_length(identifier)=32`),
    check(
      "otp_limits_registration",
      sql`
      (registration_verification_id is null and registration_expires_at is null)
      or (scope='email' and registration_verification_id is not null and registration_expires_at is not null)`,
    ),
    history("request_times"),
    history("failure_times"),
    check(
      "otp_limits_bounds",
      sql`case
    when scope in ('email','owner_cli') then cardinality(request_times)<=5 and cardinality(failure_times)<=10
    when scope in ('ip','recovery_ip') then cardinality(request_times)<=20 and cardinality(failure_times)=0
    when scope='recovery_email' then cardinality(request_times)<=10 and cardinality(failure_times)=0
    else false end`,
    ),
  ],
);
