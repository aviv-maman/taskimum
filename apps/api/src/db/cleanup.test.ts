import { expect, test } from "@playwright/test";
import { cleanupSchedule } from "./cleanup.ts";

test("cleanup starts once, skips overlapping ticks, retries on schedule and drains on stop", async () => {
  let tick: (() => void) | undefined;
  let calls = 0;
  const first = Promise.withResolvers<string>();
  const last = Promise.withResolvers<string>();
  const outcomes: object[] = [];
  const schedule = cleanupSchedule(
    async (acquired) => {
      acquired();
      calls++;
      return calls === 1 ? first.promise : last.promise;
    },
    { error: (fields) => outcomes.push(fields), info: (fields) => outcomes.push(fields) },
    (next, ms) => {
      expect(ms).toBe(86_400_000);
      tick = next;
      return setInterval(next, ms);
    },
  );
  try {
    schedule.start();
    expect(calls).toBe(1);
    tick?.();
    expect(calls).toBe(1);
    first.reject(new Error("private detail"));
    await schedule.drain();
    expect(outcomes).toEqual([{ durationMs: expect.any(Number), poolWaitMs: expect.any(Number) }]);
    tick?.();
    expect(calls).toBe(2);
    schedule.stop();
    let done = false;
    const closing = schedule.drain().then(() => {
      done = true;
    });
    await Promise.resolve();
    expect(done).toBe(false);
    last.resolve("completed");
    await closing;
    expect(outcomes[1]).toMatchObject({ outcome: "completed" });
    tick?.();
    expect(calls).toBe(2);
  } finally {
    schedule.stop();
  }
});
