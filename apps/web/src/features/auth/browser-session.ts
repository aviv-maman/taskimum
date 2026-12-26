"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { GetCurrentSessionResponse as Session } from "@/lib/api/generated/types.gen";
import { current } from "@/lib/api/session-paths";
import { destination } from "./destination";

const channelName = "taskimum.auth";
const signals = ["sign-in", "sign-out", "replacement", "account-change"] as const;
type Signal = (typeof signals)[number];
let channel: BroadcastChannel | undefined;

export function broadcast(type: Signal) {
  try {
    if (channel) channel.postMessage(type);
    else {
      const sender = new BroadcastChannel(channelName);
      sender.postMessage(type);
      sender.close();
    }
  } catch {
    /* Cross-tab messaging is optional. */
  }
}
type Observation = {
  onboardingComplete: boolean;
  sessionId: string;
  renewAfter: string | null;
} | null;
let busy: Promise<Observation | undefined> | undefined;
let cooldown = 0;
let schedule: string | null = null;
let due = Infinity;

// Only the server's wall clock shares a time base with renewAfter.
function scheduleRenewal(after: string | null, serverTime: number) {
  schedule = after;
  due =
    after && Number.isFinite(serverTime)
      ? performance.now() + Math.max(0, Date.parse(after) - serverTime)
      : Infinity;
}
let recovery: "reconcile" | "cookie-only" | undefined;
let generation = 0;
let identity: string | undefined;

export function isCurrentSession(sessionId: string) {
  return identity === sessionId;
}

export function reset(nextIdentity?: string) {
  ++generation;
  identity = nextIdentity;
  scheduleRenewal(null, 0);
  cooldown = 0;
  recovery = undefined;
}

async function contact(mode: "renew" | "cookie-only" | "reconcile") {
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

async function coordinate(renew = false): Promise<Observation | undefined> {
  if (busy) {
    const previous = generation;
    const pending = await busy;
    if (renew) return;
    return previous === generation && pending !== undefined ? pending : coordinate(false);
  }
  if (performance.now() < cooldown) return;
  const started = generation;
  const mode = renew ? (recovery ?? "renew") : "reconcile";

  const operation = async () => {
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

export async function observeBrowser() {
  // A read started before the mutation cannot confirm its outcome.
  if (busy) await busy;
  return coordinate();
}

export async function leaveOnboarding(expected: string, returnTo: string) {
  const result = await observeBrowser();
  location.replace(
    result?.sessionId === expected && result.onboardingComplete ? destination(returnTo) : "/",
  );
}

export async function confirmBrowser(expected?: string) {
  const result = await observeBrowser();
  return result !== undefined && (result?.sessionId ?? undefined) === expected;
}
export const Private = createContext<Session | null>(null);

export function useSession() {
  const session = useContext(Private);
  if (!session) throw new Error("Missing authenticated layout");
  return session;
}

export function useBrowserSession(
  session: Session | null,
  serverTime: number,
  verifyWorkspace: boolean,
) {
  const container = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState(false);
  const [ready, setReady] = useState(!verifyWorkspace);

  useEffect(() => {
    if (identity !== session?.sessionId) {
      reset(session?.sessionId);
    }
    scheduleRenewal(session?.renewAfter ?? null, serverTime);
  }, [session, serverTime]);

  useEffect(() => {
    let active = true;
    const root = container.current;

    function hide() {
      if (root) root.hidden = true;
    }

    function suspend() {
      hide();
      reset();
    }

    async function reconcile() {
      hide();
      const result = ready ? await coordinate() : await observeBrowser();
      if (!active) return;
      if (result === undefined) {
        setHidden(true);
        return;
      }
      if (result?.sessionId !== session?.sessionId) {
        reset();
        if (result) location.replace("/");
        else location.reload();
        return;
      }
      if (root && document.visibilityState === "visible") {
        root.hidden = false;
        setHidden(false);
        setReady(true);
      }
    }

    function restored(event: PageTransitionEvent) {
      if (event.persisted) location.reload();
    }

    function focus() {
      if (document.visibilityState === "visible") void reconcile();
      else hide();
    }

    function interact(event: Event) {
      if (
        !session ||
        !event.isTrusted ||
        document.visibilityState !== "visible" ||
        busy ||
        (!recovery && performance.now() < due)
      )
        return;
      void coordinate(true).then((result) => {
        if (active && result !== undefined && result?.sessionId !== session.sessionId) {
          reset();
          hide();
          if (result) location.replace("/");
          else location.reload();
        }
      });
    }
    try {
      channel = new BroadcastChannel(channelName);
      channel.onmessage = (event) => {
        if (!signals.some((type) => event.data === type)) return;
        suspend();
        if (event.data === "sign-out") location.replace("/sign-in");
        else location.replace("/");
      };
    } catch {
      /* Server validation remains authoritative. */
    }
    // A delayed page response may belong to the account that just signed out.
    if (!ready) void reconcile();
    window.addEventListener("pagehide", suspend);
    window.addEventListener("pageshow", restored);
    window.addEventListener("focus", focus);
    document.addEventListener("visibilitychange", focus);
    for (const intent of ["pointerdown", "keydown", "submit"])
      document.addEventListener(intent, interact, true);
    return () => {
      active = false;
      channel?.close();
      channel = undefined;

      window.removeEventListener("pagehide", suspend);
      window.removeEventListener("pageshow", restored);
      window.removeEventListener("focus", focus);
      document.removeEventListener("visibilitychange", focus);
      for (const intent of ["pointerdown", "keydown", "submit"])
        document.removeEventListener(intent, interact, true);
    };
  }, [session, ready]);
  return { container, hidden, ready };
}
