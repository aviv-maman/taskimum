import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";
import { test } from "@playwright/test";
import { createDelivery, type Outcome } from "./delivery.ts";

const message = {
  code: "000001",
  email: "otp@example.invalid",
  kind: "sign-in" as const,
  validUntil: 300_000,
};

test("late delivery cannot borrow time from the response or the code lifetime", async () => {
  const outcomes: Outcome[] = [];
  const delivery = createDelivery(
    async () => "accepted",
    (value) => outcomes.push(value),
    () => 300_000,
  );
  const stopped = AbortSignal.abort();
  const live = new AbortController().signal;
  delivery.reserve()?.deliver(message, 45_000, live);
  delivery.reserve()?.deliver({ ...message, validUntil: 600_000 }, 45_000, stopped);
  delivery.reserve()?.deliver({ ...message, validUntil: 600_000 }, 1999, live);
  await delivery.close();
  assert.deepEqual(outcomes, Array(3).fill("not_attempted"));
});
test("a delayed dispatch rechecks the HTTP budget before SMTP", async () => {
  let time = 0;
  const outcomes: Outcome[] = [];
  const delivery = createDelivery(
    async () => "accepted",
    (result) => outcomes.push(result),
    () => time,
  );
  delivery.reserve()?.deliver(message, 3000, new AbortController().signal);
  time = 1000;
  await delivery.close();
  assert.deepEqual(outcomes, ["not_attempted"]);
});
test("five uniform holds cover suppressed, uncertain and settled outcomes", async () => {
  for (const count of [0, 2, 5]) {
    let now = 0;
    let sends = 0;
    const delivery = createDelivery(
      async () => (++sends % 2 ? "accepted" : "rejected"),
      () => {},
      () => now,
    );
    for (let cycle = 0; cycle < 4; cycle++) {
      for (let n = 0; n < 5; n++) {
        const slot = delivery.reserve();
        assert(slot);
        if (n < count) slot.deliver(message, 45_000, new AbortController().signal);
        else slot.hold();
        slot.release();
      }
      await setImmediate();
      now += 19_999;
      assert(!delivery.reserve());
      now += 1;
    }
    assert.equal(sends, 4 * count);
    await delivery.close();
    assert(!delivery.reserve());
  }
});
test("late settlement retains capacity, rollback and exhausted budget never send", async () => {
  const late = Promise.withResolvers<Outcome>();
  let now = 10;
  const outcomes: Outcome[] = [];
  const delivery = createDelivery(
    () => late.promise,
    (outcome) => outcomes.push(outcome),
    () => now,
  );
  const slot = delivery.reserve();
  assert(slot);
  slot.release();
  slot.hold();
  const signal = new AbortController().signal;
  delivery.reserve()?.deliver(message, 45_000, signal);
  for (let i = 0; i < 4; i++) delivery.reserve()?.deliver(message, 2000, signal);
  await setImmediate();
  now += 20_001;
  for (let i = 0; i < 4; i++) assert(delivery.reserve());
  assert(!delivery.reserve());
  late.resolve("accepted");
  await setImmediate();
  assert(delivery.reserve());
  assert.deepEqual(outcomes, [
    "not_attempted",
    "not_attempted",
    "not_attempted",
    "not_attempted",
    "accepted",
  ]);
  await delivery.close();
});
test("deadline and shutdown cancel sends and rejection is always observed", async () => {
  for (const cancel of [false, true]) {
    const results: Outcome[] = [];
    const delivery = createDelivery(
      async (_, signal) => {
        await new Promise<void>((resolve) =>
          signal.addEventListener("abort", () => resolve(), { once: true }),
        );
        throw new Error("Synthetic failure");
      },
      (result) => results.push(result),
      () => 0,
    );
    delivery.reserve()?.deliver(message, cancel ? 45_000 : 2010, new AbortController().signal);
    await setImmediate();
    await delivery.close(cancel);
    assert.deepEqual(results, ["unconfirmed"]);
  }
});
