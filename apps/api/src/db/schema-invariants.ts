import type { TransactionSql } from "postgres";
import { registrationMode } from "./schema/application-settings.ts";

// Reviewed PostgreSQL 19 output for the nine tables. Compare complete definitions, including
// literals, rather than object names or counts. Recheck on schema or PostgreSQL upgrades.
// cspell:words masklen ndims isfinite jsonb pkey
const device = [
  "CHECK ((browser_family = ANY (ARRAY['Edge'::text, 'Firefox'::text, 'Chrome'::text, 'Safari'::text])))",
  `CHECK ((masklen(ip_address) =
CASE family(ip_address)
    WHEN 4 THEN 32
    WHEN 6 THEN 128
    ELSE NULL::integer
END))`,
  "CHECK ((os_family = ANY (ARRAY['Windows'::text, 'Android'::text, 'iOS'::text, 'macOS'::text, 'Linux'::text])))",
];
const required = {
  application_settings: [
    "FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE RESTRICT",
    "PRIMARY KEY (id)",
    "CHECK ((id = 1))",
    "DEFAULT created_at = now()",
    "DEFAULT id = 1",
    "DEFAULT updated_at = now()",
    "CREATE UNIQUE INDEX application_settings_pkey ON public.application_settings USING btree (id)",
  ],
  authentication_key_state: [
    "CHECK ((octet_length(key_fingerprint) = 32))",
    "PRIMARY KEY (id)",
    "CHECK ((id = 1))",
    "CREATE UNIQUE INDEX authentication_key_state_pkey ON public.authentication_key_state USING btree (id)",
  ],
  otp_limits: [
    `CHECK (
CASE
    WHEN (scope = ANY (ARRAY['email'::text, 'owner_cli'::text])) THEN ((cardinality(request_times) <= 5) AND (cardinality(failure_times) <= 10))
    WHEN (scope = ANY (ARRAY['ip'::text, 'recovery_ip'::text])) THEN ((cardinality(request_times) <= 20) AND (cardinality(failure_times) = 0))
    WHEN (scope = 'recovery_email'::text) THEN ((cardinality(request_times) <= 10) AND (cardinality(failure_times) = 0))
    ELSE false
END)`,
    `CHECK (
CASE
    WHEN (cardinality(failure_times) = 0) THEN true
    WHEN ((array_ndims(failure_times) = 1) AND (array_lower(failure_times, 1) = 1)) THEN ((array_position(failure_times, NULL::timestamp with time zone) IS NULL) AND (array_position(failure_times, 'infinity'::timestamp with time zone) IS NULL) AND (array_position(failure_times, '-infinity'::timestamp with time zone) IS NULL))
    ELSE false
END)`,
    "CHECK ((octet_length(identifier) = 32))",
    "PRIMARY KEY (id)",
    "CHECK (((registration_verification_id IS NULL) OR (scope = 'email'::text)))",
    `CHECK (
CASE
    WHEN (cardinality(request_times) = 0) THEN true
    WHEN ((array_ndims(request_times) = 1) AND (array_lower(request_times, 1) = 1)) THEN ((array_position(request_times, NULL::timestamp with time zone) IS NULL) AND (array_position(request_times, 'infinity'::timestamp with time zone) IS NULL) AND (array_position(request_times, '-infinity'::timestamp with time zone) IS NULL))
    ELSE false
END)`,
    "UNIQUE (scope, identifier)",
    "DEFAULT failure_times = '{}'::timestamp with time zone[]",
    "DEFAULT id = uuidv7()",
    "DEFAULT request_times = '{}'::timestamp with time zone[]",
    "CREATE UNIQUE INDEX otp_limits_pkey ON public.otp_limits USING btree (id)",
    "CREATE UNIQUE INDEX otp_limits_scope_identifier_unique ON public.otp_limits USING btree (scope, identifier)",
  ],
  recovery_codes: [
    "CHECK ((octet_length(code_digest) = 32))",
    "PRIMARY KEY (id)",
    "CHECK (((slot >= 1) AND (slot <= 10)))",
    "UNIQUE (user_id, code_digest)",
    "UNIQUE (user_id, slot)",
    "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE",
    "DEFAULT created_at = now()",
    "DEFAULT id = uuidv7()",
    "CREATE UNIQUE INDEX recovery_codes_pkey ON public.recovery_codes USING btree (id)",
    "CREATE UNIQUE INDEX recovery_codes_user_id_code_digest_unique ON public.recovery_codes USING btree (user_id, code_digest)",
    "CREATE UNIQUE INDEX recovery_codes_user_id_slot_unique ON public.recovery_codes USING btree (user_id, slot)",
  ],
  security_events: [
    `CHECK (
CASE
    WHEN ((event_type = 'registration_mode_change'::text) AND (outcome = 'success'::text)) THEN ((metadata IS NOT NULL) AND (metadata = ANY (ARRAY['{"newMode": "disabled", "previousMode": "open"}'::jsonb, '{"newMode": "open", "previousMode": "disabled"}'::jsonb])))
    ELSE (metadata IS NULL)
END)`,
    "CHECK (((outcome = ANY (ARRAY['success'::text, 'failure'::text, 'blocked'::text])) OR ((event_type = 'sign_out'::text) AND (outcome = 'unconfirmed'::text))))",
    "PRIMARY KEY (id)",
    "CHECK ((event_type = ANY (ARRAY['sign_in'::text, 'sign_out'::text, 'sign_out_all'::text, 'session_revoke'::text, 'account_register'::text, 'email_change'::text, 'account_recovery'::text, 'owner_recovery'::text, 'recovery_codes_regenerate'::text, 'registration_mode_change'::text])))",
    "DEFAULT created_at = now()",
    "DEFAULT id = uuidv7()",
    "CREATE INDEX security_events_created_at_idx ON public.security_events USING btree (created_at)",
    "CREATE UNIQUE INDEX security_events_pkey ON public.security_events USING btree (id)",
    "CREATE INDEX security_events_user_id_created_at_idx ON public.security_events USING btree (user_id, created_at DESC NULLS LAST)",
    ...device,
  ],
  sessions: [
    "CHECK ((octet_length(token_digest) = 32))",
    "PRIMARY KEY (id)",
    "UNIQUE (token_digest)",
    "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE",
    "DEFAULT id = uuidv7()",
    "CREATE INDEX sessions_expires_at_idx ON public.sessions USING btree (expires_at)",
    "CREATE UNIQUE INDEX sessions_pkey ON public.sessions USING btree (id)",
    "CREATE UNIQUE INDEX sessions_token_digest_unique ON public.sessions USING btree (token_digest)",
    "CREATE INDEX sessions_user_id_idx ON public.sessions USING btree (user_id)",
    ...device,
  ],
  users: [
    "CHECK ((auth_version >= 0))",
    "CHECK (((email = lower(email)) AND (octet_length(email) <= 254)))",
    "UNIQUE (email)",
    "PRIMARY KEY (id)",
    "DEFAULT auth_version = 0",
    "DEFAULT created_at = now()",
    "DEFAULT email_verified = false",
    "DEFAULT id = uuidv7()",
    "DEFAULT updated_at = now()",
    "CREATE UNIQUE INDEX users_email_unique ON public.users USING btree (email)",
    "CREATE UNIQUE INDEX users_pkey ON public.users USING btree (id)",
  ],
  verifications: [
    "CHECK (((failed_attempts >= 0) AND (failed_attempts <= 3)))",
    "CHECK (((kind = ANY (ARRAY['registration'::text, 'sign-in'::text, 'email-change-current'::text, 'email-change-new'::text, 'account-recovery'::text, 'owner-recovery'::text])) AND ((user_id IS NOT NULL) = (kind <> 'registration'::text)) AND ((auth_version IS NOT NULL) = (kind <> 'registration'::text)) AND ((auth_version IS NULL) OR (auth_version >= 0)) AND ((initiating_session_id IS NOT NULL) = (kind = ANY (ARRAY['email-change-current'::text, 'email-change-new'::text]))) AND ((recovery_code_id IS NOT NULL) = (kind = 'account-recovery'::text)) AND ((address_change_digest IS NOT NULL) = (kind <> ALL (ARRAY['registration'::text, 'sign-in'::text]))) AND ((authorization_expires_at IS NOT NULL) = (address_change_digest IS NOT NULL))))",
    "CHECK ((isfinite(created_at) AND isfinite(updated_at) AND isfinite(expires_at) AND (updated_at >= created_at) AND (expires_at > created_at) AND (expires_at <= (created_at + '00:05:00'::interval)) AND ((authorization_expires_at IS NULL) OR (isfinite(authorization_expires_at) AND (expires_at <= authorization_expires_at)))))",
    "CHECK (((octet_length(code_digest) = 32) AND ((address_change_digest IS NULL) OR (octet_length(address_change_digest) = 32))))",
    `CHECK (((identifier COLLATE "C") ~ '^[0-9a-f]{64}$'::text))`,
    "UNIQUE (identifier)",
    "PRIMARY KEY (id)",
    "DEFAULT failed_attempts = 0",
    "DEFAULT id = uuidv7()",
    "CREATE INDEX verifications_expires_at_idx ON public.verifications USING btree (expires_at)",
    "CREATE UNIQUE INDEX verifications_identifier_unique ON public.verifications USING btree (identifier)",
    "CREATE UNIQUE INDEX verifications_pkey ON public.verifications USING btree (id)",
  ],
  workspaces: [
    "UNIQUE (owner_user_id)",
    "FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE RESTRICT",
    "PRIMARY KEY (id)",
    `CHECK (((slug COLLATE "C") ~ '^ws-[0-9a-f]{24}$'::text))`,
    "UNIQUE (slug)",
    "DEFAULT created_at = now()",
    "DEFAULT id = uuidv7()",
    "DEFAULT updated_at = now()",
    "CREATE UNIQUE INDEX workspaces_owner_user_id_unique ON public.workspaces USING btree (owner_user_id)",
    "CREATE UNIQUE INDEX workspaces_pkey ON public.workspaces USING btree (id)",
    "CREATE UNIQUE INDEX workspaces_slug_unique ON public.workspaces USING btree (slug)",
  ],
};

// cspell:words conrelid convalidated conenforced contype condeferrable confrelid
// cspell:words indrelid indexrelid indisvalid indisready indislive adbin adrelid adnum
// cspell:words attrelid attnum attname attgenerated relname relnamespace regnamespace regclass
// cspell:words constraintdef indexdef attrdef enumlabel enumsortorder enumtypid regtype
export async function verifySchema(sql: TransactionSql) {
  const rows = await sql`with tables as (
    select oid,relname from pg_class where relnamespace='public'::regnamespace
      and relname in ${sql(Object.keys(required))}
  )
  select t.relname, pg_get_constraintdef(c.oid) as definition,
      c.convalidated and c.conenforced and not c.condeferrable
      and (c.contype <> 'f' or c.confrelid='public.users'::regclass) as ok
    from tables t join pg_constraint c on c.conrelid=t.oid
    where c.contype in ('p','u','c','f','n')
  union all
  select t.relname,pg_get_indexdef(i.indexrelid),i.indisvalid and i.indisready and i.indislive
    from tables t join pg_index i on i.indrelid=t.oid
  union all
  select t.relname, 'DEFAULT ' || a.attname || ' = ' || pg_get_expr(d.adbin,d.adrelid),
      a.attgenerated=''
    from tables t join pg_attrdef d on d.adrelid=t.oid
      join pg_attribute a on a.attrelid=t.oid and a.attnum=d.adnum
  union all
  select 'application_settings', 'registration_mode',
      jsonb_agg(enumlabel order by enumsortorder) = ${JSON.stringify(registrationMode.enumValues)}::text::jsonb
    from pg_enum where enumtypid='public.registration_mode'::regtype`;
  if (!rows.every((row) => row.ok)) throw new Error("Database schema verification failed");
  for (const [name, definitions] of Object.entries(required)) {
    const actual = new Set(rows.filter((row) => row.relname === name).map((row) => row.definition));
    if (!definitions.every((definition) => actual.has(definition)))
      throw new Error("Database schema verification failed");
  }
}
