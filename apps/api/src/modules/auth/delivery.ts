import { setImmediate } from "node:timers/promises";
import type { IdentityKind } from "./otp.ts";

type Reservation = {
  deliver(message: Message, remaining: number, request: AbortSignal): void;
  hold: () => boolean;
  release: () => boolean;
};

export type Message = {
  email: string;
  validUntil: number;
} & (
  | { kind: "sign-in" | "registration" | IdentityKind; code: string }
  | { kind: "codes-replaced" | "email-changed"; code?: never }
);
export type Outcome = "accepted" | "rejected" | "failed" | "unconfirmed" | "not_attempted";
export type Send = (message: Message, signal: AbortSignal) => Promise<Outcome>;
type Slot = { until: number; active: boolean };
export type Delivery = {
  close: (cancel?: boolean) => Promise<void>;
  reserve: () => Reservation | undefined;
  stop: () => void;
};

export function createDelivery(
  send: Send,
  report: (outcome: Outcome) => void,
  now = () => performance.now(),
): Delivery {
  const slots = new Set<Slot>();
  const pending = new Set<Promise<void>>();
  const shutdown = new AbortController();
  let closed = false;

  function record(outcome: Outcome): void {
    try {
      report(outcome);
    } catch {
      /* Diagnostics must not change an established result. */
    }
  }

  function reserve(): Reservation | undefined {
    if (closed) return;
    const time = now();
    // Inactive holds retain only two scalars. Reap on admission even if timers are late.
    for (const slot of slots) if (!slot.active && slot.until <= time) slots.delete(slot);
    if (slots.size >= 5) return;
    const slot = { active: false, until: Infinity };
    slots.add(slot);
    let finished = false;

    function finish(hold: boolean): boolean {
      if (finished) return false;
      finished = true;
      if (!hold || closed) slots.delete(slot);
      else slot.until = now() + 20_000;

      return true;
    }

    return {
      deliver(message: Message, remaining: number, request: AbortSignal): void {
        if (!finish(true)) return;
        const start = now();
        const ms = Math.floor(Math.min(20_000, remaining - 2_000, message.validUntil - start));
        if (ms <= 0 || request.aborted || closed) {
          record("not_attempted");

          return;
        }
        const signal = AbortSignal.any([shutdown.signal, request, AbortSignal.timeout(ms)]);
        slot.active = true;
        // Start outside the response path. Timers can fire late, so check the budget
        // again on dispatch and count any late send until the transport settles.
        const operation = setImmediate()
          .then<Outcome>(() =>
            signal.aborted || now() >= start + ms ? "not_attempted" : send(message, signal),
          )
          .then(record, () => record("unconfirmed"))
          .finally(() => {
            slot.active = false;
            pending.delete(operation);
            if (closed || slot.until <= now()) slots.delete(slot);
          });
        pending.add(operation);
      },
      hold: () => finish(true),
      release: () => finish(false),
    };
  }

  function stop(): void {
    closed = true;
    slots.clear();
  }

  async function close(cancel = false): Promise<void> {
    stop();
    if (cancel) shutdown.abort();
    await Promise.all(pending);
  }

  return { close, reserve, stop };
}
