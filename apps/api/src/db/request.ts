import { sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { Fragment, Sql } from "postgres";

type RequestBudget = {
  beforeStatement: (tx: Transaction) => Promise<void>;
  check: () => void;
  reconcile: (
    pool: Sql,
    originalPid: number,
    lookup: Fragment,
    mode?: "exists" | "nullable-boolean",
  ) => Promise<boolean | undefined>;
  remaining: () => number;
  signal: AbortSignal;
};

export const handlerTimeout = 45_000;
export const statementTimeout = 30_000;
type Transaction = Parameters<Parameters<PostgresJsDatabase["transaction"]>[0]>[0];

// This classifies the individual statement. Earlier commits and a lost COMMIT reply are separate.
export function statementFailure(error: unknown): "aborted" | "cancelled" | "unknown" | "unsent" {
  const codes = new Set<string>();
  const seen = new Set<unknown>();
  while (error && typeof error === "object" && !seen.has(error)) {
    seen.add(error);
    if ("code" in error && typeof error.code === "string") codes.add(error.code);
    error = "cause" in error ? error.cause : undefined;
  }
  if (
    codes.has("CANCEL_UNANSWERED") ||
    codes.has("CONNECTION_DESTROYED") ||
    codes.has("CONNECTION_CLOSED")
  )
    return "unknown";
  if (codes.has("QUEUE_TIMEOUT")) return "unsent";
  if (codes.has("57014")) return "cancelled";
  if (codes.has("40001") || codes.has("40P01") || codes.has("TRANSACTION_ROLLED_BACK"))
    return "aborted";

  return "unknown";
}

// Create once per handler with Fastify's request.signal and reply.elapsedTime.
// Check before starting work, between statements and before leaving the transaction callback.
export function requestBudget(signal: AbortSignal, elapsedTime: number): RequestBudget {
  const deadline = performance.now() + handlerTimeout - elapsedTime;

  const remaining = (): number => Math.max(0, Math.floor(deadline - performance.now()));
  let attempted = false;

  function check(): void {
    signal.throwIfAborted();
    if (!remaining()) throw new Error("Request deadline reached");
  }

  // Drizzle does not forward AbortSignal to an executing statement. Recalculate immediately
  // before each transaction statement. Keep 100 ms for the round trip and rollback.
  async function beforeStatement(tx: Transaction): Promise<void> {
    check();
    const limit = remaining() - 100;
    if (limit <= 0) throw new Error("Insufficient request time for database work");
    if (limit >= statementTimeout) return;
    // Local to this transaction. Zero would turn the timeout off.
    await tx.execute(sql`select set_config('statement_timeout', ${String(limit)}, true)`);
    check();
    if (remaining() < limit) throw new Error("Insufficient request time for database work");
  }

  // Only observe a postcondition. An inconclusive read must never be treated as absence.
  async function reconcile(
    pool: Sql,
    originalPid: number,
    lookup: Fragment,
    mode: "exists" | "nullable-boolean" = "exists",
  ): Promise<boolean | undefined> {
    const available = remaining() - pool.options.cancel_timeout * 1000;
    if (
      attempted ||
      signal.aborted ||
      available <= 0 ||
      !Number.isInteger(originalPid) ||
      originalPid <= 0
    )
      return;
    attempted = true;
    const stop = AbortSignal.any([signal, AbortSignal.timeout(available)]);
    try {
      using connection = await pool.reserve().signal(stop);
      stop.throwIfAborted();
      const result = mode === "exists" ? pool`exists (${lookup})` : pool`(${lookup})`;
      const [row] = await connection`select case when not pg_is_in_recovery()
        and pg_backend_pid() <> ${originalPid} then ${result} end as present`.signal(stop);
      stop.throwIfAborted();
      check();

      return typeof row?.present === "boolean" ? row.present : undefined;
    } catch {
      // Acquisition, cancellation and read failures all leave the outcome unresolved.
      return;
    }
  }

  return { beforeStatement, check, reconcile, remaining, signal };
}
