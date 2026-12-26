import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { Budget } from "./auth.repository.ts";
import { type AuthEvent, insertEvent } from "./security-events.repository.ts";

export function deviceLabels(agent: string): {
  readonly browserFamily: "Chrome" | "Edge" | "Firefox" | "Safari" | null;
  readonly osFamily: "Android" | "Linux" | "Windows" | "iOS" | "macOS" | null;
} {
  const browserFamily = agent.includes("Edg/")
    ? "Edge"
    : agent.includes("Firefox/")
      ? "Firefox"
      : agent.includes("Chrome/")
        ? "Chrome"
        : agent.includes("Safari/")
          ? "Safari"
          : null;
  const osFamily = agent.includes("Windows NT")
    ? "Windows"
    : agent.includes("Android")
      ? "Android"
      : agent.includes("iPhone")
        ? "iOS"
        : agent.includes("Macintosh")
          ? "macOS"
          : agent.includes("Linux")
            ? "Linux"
            : null;

  return { browserFamily, osFamily } as const;
}

export function blockedCache(clock = () => performance.now()): {
  admit(ip: string): boolean;
  close(): void;
} {
  const entries = new Map<string, { timer: NodeJS.Timeout; until: number }>();

  function remove(ip: string): void {
    clearTimeout(entries.get(ip)?.timer);
    entries.delete(ip);
  }

  return {
    admit(ip: string): boolean {
      const existing = entries.get(ip);
      const now = clock();
      if (existing && existing.until > now) return false;
      if (existing) remove(ip);
      const oldest = entries.keys().next().value;
      if (entries.size >= 1000 && oldest) remove(oldest);
      entries.set(ip, { timer: setTimeout(remove, 900_000, ip).unref(), until: now + 900_000 });

      return true;
    },
    close(): void {
      for (const ip of entries.keys()) remove(ip);
    },
  };
}

export function authEvents(
  db: PostgresJsDatabase,
  warn: (event: Pick<AuthEvent, "requestId" | "eventType" | "outcome">) => void,
): { close: () => void; record(event: AuthEvent, budget: Budget): Promise<void> } {
  const cache = blockedCache();

  return {
    close: cache.close,
    async record(event: AuthEvent, budget: Budget): Promise<void> {
      if (
        event.eventType === "sign_in" &&
        event.outcome === "blocked" &&
        event.ipAddress &&
        !cache.admit(event.ipAddress)
      )
        return;
      try {
        await insertEvent(db, event, budget);
      } catch {
        try {
          warn({ eventType: event.eventType, outcome: event.outcome, requestId: event.requestId });
        } catch {
          // The authentication decision is already final.
        }
      }
    },
  };
}
