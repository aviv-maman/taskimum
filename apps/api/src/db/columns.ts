import { type HasDefault, type IsPrimaryKey, type NotNull, sql } from "drizzle-orm";
import {
  type CheckBuilder,
  check,
  customType,
  inet,
  type PgInetBuilderInitial,
  type PgTextBuilderInitial,
  type PgTimestampStringBuilderInitial,
  type PgUUIDBuilderInitial,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

type TimestampColumn = HasDefault<NotNull<ReturnType<typeof instant>>>;

export const binary = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});

export const id = (): HasDefault<IsPrimaryKey<NotNull<PgUUIDBuilderInitial<"">>>> =>
  uuid().primaryKey().default(sql`uuidv7()`);

// Keep microseconds on the wire, including timestamps used in authorization.
export const instant = (name: string): PgTimestampStringBuilderInitial<string> =>
  timestamp(name, { mode: "string", withTimezone: true });

export const timestamps = (): { createdAt: TimestampColumn; updatedAt: TimestampColumn } => ({
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
});

export const device = (): {
  browserFamily: PgTextBuilderInitial<"browser_family", [string, ...string[]]>;
  ipAddress: PgInetBuilderInitial<"ip_address">;
  osFamily: PgTextBuilderInitial<"os_family", [string, ...string[]]>;
} => ({
  browserFamily: text("browser_family"),
  ipAddress: inet("ip_address"),
  osFamily: text("os_family"),
});

export const deviceChecks = (table: string): CheckBuilder[] => [
  check(
    `${table}_host`,
    sql`masklen(ip_address) = case family(ip_address) when 4 then 32 when 6 then 128 end`,
  ),
  check(`${table}_browser`, sql`browser_family in ('Edge','Firefox','Chrome','Safari')`),
  check(`${table}_os`, sql`os_family in ('Windows','Android','iOS','macOS','Linux')`),
];
