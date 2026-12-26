import { sql } from "drizzle-orm";
import { check, customType, inet, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const binary = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});

export const id = () => uuid().primaryKey().default(sql`uuidv7()`);

// Keep microseconds on the wire, including timestamps used in authorization.
export const instant = (name: string) => timestamp(name, { mode: "string", withTimezone: true });

export const timestamps = () => ({
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
});

export const device = () => ({
  browserFamily: text("browser_family"),
  ipAddress: inet("ip_address"),
  osFamily: text("os_family"),
});

// cspell:words masklen
export const deviceChecks = (table: string) => [
  check(
    `${table}_host`,
    sql`masklen(ip_address) = case family(ip_address) when 4 then 32 when 6 then 128 end`,
  ),
  check(`${table}_browser`, sql`browser_family in ('Edge','Firefox','Chrome','Safari')`),
  check(`${table}_os`, sql`os_family in ('Windows','Android','iOS','macOS','Linux')`),
];
