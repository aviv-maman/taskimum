import { expect, test } from "@playwright/test";
import { broadcast, observeBrowser, reset, subscribeToSession } from "./browser-session";

const channels: TestChannel[] = [];
const originalChannel = globalThis.BroadcastChannel;

class TestChannel {
  closed = false;
  onmessage: ((event: MessageEvent) => void) | null = null;
  sent: string[] = [];

  constructor(readonly name: string) {
    channels.push(this);
  }

  postMessage(message: string): void {
    this.sent.push(message);
  }

  close(): void {
    this.closed = true;
  }
}

function channelAt(index: number): TestChannel {
  const channel = channels[index];
  if (!channel) throw new Error("Expected a session channel");
  return channel;
}

test.describe("session notifications", () => {
  test.beforeEach(() => {
    Object.defineProperty(globalThis, "BroadcastChannel", { value: TestChannel });
  });

  test.afterEach(() => {
    Object.defineProperty(globalThis, "BroadcastChannel", { value: originalChannel });
    channels.length = 0;
  });

  test("only known signals reach the subscriber, and cleanup stops delivery", () => {
    const seen: string[] = [];
    const unsubscribe = subscribeToSession((signal) => seen.push(signal));
    const channel = channelAt(0);
    expect(channel.name).toBe("taskimum.auth");
    const receive = channel.onmessage;
    receive?.(new MessageEvent("message", { data: "unknown" }));
    receive?.(new MessageEvent("message", { data: "sign-out" }));
    unsubscribe();
    receive?.(new MessageEvent("message", { data: "replacement" }));
    expect(seen).toEqual(["sign-out"]);
    expect(channel.closed).toBe(true);
  });

  test("obsolete cleanup cannot close or disconnect the newer subscription", () => {
    const first = subscribeToSession(() => {});
    const second = subscribeToSession(() => {});
    first();
    try {
      broadcast("replacement");
      expect(channelAt(0).closed).toBe(true);
      expect(channelAt(1).closed).toBe(false);
      expect(channelAt(1).sent).toEqual(["replacement"]);
      expect(channels).toHaveLength(2);
    } finally {
      second();
    }
  });

  test("broadcast without a subscription closes its temporary sender", () => {
    broadcast("account-change");
    expect(channelAt(0).sent).toEqual(["account-change"]);
    expect(channelAt(0).closed).toBe(true);
  });

  test("a failed post still closes its temporary sender", () => {
    class FailedSender extends TestChannel {
      override postMessage(): void {
        throw new Error("Unavailable");
      }
    }
    Object.defineProperty(globalThis, "BroadcastChannel", { value: FailedSender });
    broadcast("sign-in");
    expect(channelAt(0).closed).toBe(true);
  });

  test("unavailable messaging allows setup, broadcasting and cleanup", () => {
    Object.defineProperty(globalThis, "BroadcastChannel", { value: undefined });
    const unsubscribe = subscribeToSession(() => {});
    broadcast("sign-out");
    unsubscribe();
    expect(channels).toHaveLength(0);
  });
});

test("a view hidden during the first wait cannot start a new lookup", async () => {
  const original = globalThis.fetch;
  const pending = Promise.withResolvers<Response>();
  let requests = 0;
  let visible = true;
  globalThis.fetch = () => {
    requests++;
    return pending.promise;
  };
  try {
    const initial = observeBrowser();
    const view = observeBrowser(() => visible);
    visible = false;
    pending.resolve(new Response(null, { status: 401 }));
    expect(await initial).toBeNull();
    expect(await view).toBeUndefined();
    expect(requests).toBe(1);
  } finally {
    globalThis.fetch = original;
    reset();
  }
});

test("a waiting view must still have permission before a recursive session lookup", async () => {
  const original = globalThis.fetch;
  const first = Promise.withResolvers<Response>();
  const second = Promise.withResolvers<Response>();
  const started = Promise.withResolvers<void>();
  let allowed = true;
  let requests = 0;
  globalThis.fetch = async () => {
    requests++;
    if (requests === 1) return first.promise;
    if (requests === 2) {
      started.resolve();
      return second.promise;
    }
    return new Response(null, { status: 401 });
  };
  try {
    const initial = observeBrowser();
    // Both wait for the first request. The mutation starts the next read before the view can.
    const mutation = observeBrowser();
    const view = observeBrowser(() => allowed);
    first.resolve(new Response(null, { status: 401 }));
    await started.promise;
    allowed = false;
    reset();
    second.resolve(new Response(null, { status: 401 }));
    expect(await initial).toBeNull();
    expect(await mutation).toBeUndefined();
    expect(await view).toBeUndefined();
    expect(requests).toBe(2);
  } finally {
    globalThis.fetch = original;
    reset();
  }
});
