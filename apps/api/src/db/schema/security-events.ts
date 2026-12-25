import { sql } from "drizzle-orm";
import { check, index, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { device, deviceChecks, id, instant } from "../columns.ts";

type ModeChange =
  { previousMode: "open"; newMode: "disabled" } | { previousMode: "disabled"; newMode: "open" };
export const securityEvents = pgTable(
  "security_events",
  {
    eventType: text("event_type", {
      enum: [
        "sign_in",
        "sign_out",
        "sign_out_all",
        "session_revoke",
        "account_register",
        "email_change",
        "account_recovery",
        "owner_recovery",
        "recovery_codes_regenerate",
        "registration_mode_change",
      ],
    }).notNull(),
    id: id(),
    outcome: text({ enum: ["success", "failure", "blocked", "unconfirmed"] }).notNull(),
    userId: uuid("user_id"),
    ...device(),
    createdAt: instant("created_at").notNull().defaultNow(),
    metadata: jsonb().$type<ModeChange>(),
    requestId: uuid("request_id"),
  },
  (t) => [
    ...deviceChecks("security_events"),
    check(
      "security_events_type",
      sql`event_type in ('sign_in','sign_out','sign_out_all','session_revoke','account_register','email_change','account_recovery','owner_recovery','recovery_codes_regenerate','registration_mode_change')`,
    ),
    check(
      "security_events_outcome",
      sql`outcome in ('success','failure','blocked') or (event_type='sign_out' and outcome='unconfirmed')`,
    ),
    check(
      "security_events_metadata",
      sql`case when event_type='registration_mode_change' and outcome='success'
    then metadata is not null and metadata in ('{"previousMode":"open","newMode":"disabled"}'::jsonb,'{"previousMode":"disabled","newMode":"open"}'::jsonb)
    else metadata is null end`,
    ),
    index("security_events_user_id_created_at_idx").on(t.userId, t.createdAt.desc()),
    index("security_events_created_at_idx").on(t.createdAt),
  ],
);
