"use client";
import { current } from "@/lib/api/session-paths";
import { destination } from "./destination";

type Contact = (NonNullable<SessionObservation> & { serverTime: number }) | null;

const channelName = "taskimum.auth";
const signals = ["sign-in", "sign-out", "replacement", "account-change"] as const;
export type SessionSignal = (typeof signals)[number];
let channel: BroadcastChannel | undefined;

export function broadcast(type: SessionSignal): void {
  try {
    if (channel) channel.postMessage(type);
    else {
      const sender = new BroadcastChannel(channelName);
      try {
        sender.postMessage(type);
      } finally {
        sender.close();
      }
    }
  } catch {
    /* Cross-tab messaging is optional. */
  }
}

export function subscribeToSession(onSignal: (signal: SessionSignal) => void): () => void {
  let subscription: BroadcastChannel;
  try {
    subscription = new BroadcastChannel(channelName);
  } catch {
    // Server validation remains authoritative without cross-tab messaging.
    return () => {};
  }
  channel = subscription;
  subscription.onmessage = (event) => {
    if (channel !== subscription) return;
    const signal = signals.find((type) => event.data === type);
    if (signal) onSignal(signal);
  };

  return () => {
    subscription.onmessage = null;
    subscription.close();
    if (channel === subscription) channel = undefined;
  };
}

export type SessionObservation = {
  onboardingComplete: boolean;
  sessionId: string;
  renewAfter: string | null;
} | null;
let busy: Promise<SessionObservation | undefined> | undefined;
let cooldown = 0;
let schedule: string | null = null;
let due = Infinity;
let recovery: "reconcile" | "cookie-only" | undefined;
let generation = 0;
let identity: string | undefined;

// Only the server's wall clock shares a time base with renewAfter.
function scheduleRenewal(after: string | null, serverTime: number): void {
  schedule = after;
  due =
    after && Number.isFinite(serverTime)
      ? performance.now() + Math.max(0, Date.parse(after) - serverTime)
      : Infinity;
}

export function isCurrentSession(sessionId: string): boolean {
  return identity === sessionId;
}

export function reset(nextIdentity?: string): void {
  ++generation;
  identity = nextIdentity;
  scheduleRenewal(null, 0);
  cooldown = 0;
  recovery = undefined;
}

export function synchronizeSession(
  sessionId: string | undefined,
  renewAfter: string | null,
  serverTime: number,
): void {
  if (identity !== sessionId) reset(sessionId);
  scheduleRenewal(renewAfter, serverTime);
}

async function contact(mode: "renew" | "cookie-only" | "reconcile"): Promise<Contact> {
  const renewing = mode !== "reconcile";
  const reply = await fetch(renewing ? `${current}/renew` : current, {
    cache: "no-store",
    headers: {
      "content-type": "application/json",
      "x-taskimum-action": renewing ? "renew" : "reconcile",
    },
    method: renewing ? "POST" : "GET",
    redirect: "error",
    signal: AbortSignal.timeout(49000),
    ...(renewing ? { body: JSON.stringify({ mode }) } : {}),
  });
  if (reply.status === 401) return null;
  const data: unknown = await reply.json();
  if (!reply.ok) {
    const delay =
      data && typeof data === "object" && "wait" in data && typeof data.wait === "number"
        ? data.wait
        : 0;
    throw new RetryLater(delay);
  }
  if (
    !data ||
    typeof data !== "object" ||
    !("renewAfter" in data) ||
    (data.renewAfter !== null && typeof data.renewAfter !== "string")
  )
    throw new RetryLater(0);
  if (!renewing && "sessionId" in data && typeof data.sessionId === "string")
    return {
      onboardingComplete:
        "user" in data &&
        data.user !== null &&
        typeof data.user === "object" &&
        "onboardingComplete" in data.user &&
        data.user.onboardingComplete === true,
      renewAfter: data.renewAfter,
      serverTime: Date.parse(reply.headers.get("date") ?? ""),
      sessionId: data.sessionId,
    };
  if (!renewing) throw new RetryLater(0);

  return { onboardingComplete: false, renewAfter: data.renewAfter, serverTime: 0, sessionId: "" };
}

class RetryLater extends Error {
  wait: number;
  constructor(seconds: number) {
    super("Session unavailable");
    this.wait = seconds;
  }
}

async function coordinate(
  renew: boolean,
  canStart?: () => boolean,
): Promise<SessionObservation | undefined> {
  // Recheck even when a generation change forces another read after waiting.
  if (canStart && !canStart()) return;
  if (busy) {
    const previous = generation;
    const pending = await busy;
    if (renew) return;

    return previous === generation && pending !== undefined ? pending : coordinate(false, canStart);
  }
  if (performance.now() < cooldown) return;
  const started = generation;
  const mode = renew ? (recovery ?? "renew") : "reconcile";

  const operation = async (): Promise<Contact | undefined> => {
    try {
      if (mode !== "reconcile") {
        const updated = await contact(mode);
        if (started !== generation) return;
        if (!updated) return null;
        recovery = undefined;
      }
      const result = await contact("reconcile");
      if (started !== generation) return;
      // Only a later interaction may recover a cookie after a confirmed extension.
      if (recovery === "reconcile") {
        recovery =
          result &&
          result.sessionId === identity &&
          schedule !== null &&
          (result.renewAfter === null || Date.parse(result.renewAfter) > Date.parse(schedule))
            ? "cookie-only"
            : undefined;
      }
      scheduleRenewal(result?.renewAfter ?? null, result?.serverTime ?? 0);

      return result;
    } catch (error) {
      if (started === generation) {
        cooldown =
          performance.now() + 1000 * Math.max(30, error instanceof RetryLater ? error.wait : 0);
        if (mode === "renew") recovery = "reconcile";
      }

      return;
    } finally {
      busy = undefined;
    }
  };
  busy = operation();

  return busy;
}

export function renewIfDue(): Promise<SessionObservation | undefined> | undefined {
  if (busy || (!recovery && performance.now() < due)) return;

  return coordinate(true);
}

export async function observeBrowser(
  canStart?: () => boolean,
): Promise<SessionObservation | undefined> {
  // A read started before a mutation or tab return cannot confirm the current credential.
  if (busy) await busy;

  return coordinate(false, canStart);
}

export async function leaveOnboarding(expected: string, returnTo: string): Promise<void> {
  const result = await observeBrowser();
  location.replace(
    result?.sessionId === expected && result.onboardingComplete ? destination(returnTo) : "/",
  );
}

export async function confirmBrowser(expected?: string): Promise<boolean> {
  const result = await observeBrowser();

  return result !== undefined && (result?.sessionId ?? undefined) === expected;
}
