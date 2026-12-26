import type { SQL } from "drizzle-orm";

// Drizzle accepts .where(undefined) and silently omits the filter.
export function requireFilter(filter: SQL | null | undefined): SQL {
  if (!filter) throw new TypeError("A mutation filter is required");

  return filter;
}
