"use client";
import { createContext, type RefObject, useContext, useEffect, useRef, useState } from "react";
import type {
  GetCurrentSessionResponse as Session,
  RecoveryCodeStatusResponse as Status,
} from "@/lib/api/generated/types.gen";
import { current } from "@/lib/api/session-paths";
import { destination } from "./destination";

type Contact = (NonNullable<Observation> & { serverTime: number }) | null;

type BoundaryState = {
  session: Session | null;
  overlayVersion: number;
  dismissed: () => boolean;
  retry: () => void;
};

type BrowserSessionState = {
  container: RefObject<HTMLElement | null>;
  dismissed: () => boolean;
  hidden: boolean;
  overlayVersion: number;
  ready: boolean;
  retry: () => void;
  retryButton: RefObject<HTMLButtonElement | null>;
};

const channelName = "taskimum.auth";
const signals = ["sign-in", "sign-out", "replacement", "account-change"] as const;
type Signal = (typeof signals)[number];
let channel: BroadcastChannel | undefined;

export function broadcast(type: Signal): void {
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
function scheduleRenewal(after: string | null, serverTime: number): void {
  schedule = after;
  due =
    after && Number.isFinite(serverTime)
      ? performance.now() + Math.max(0, Date.parse(after) - serverTime)
      : Infinity;
}
let recovery: "reconcile" | "cookie-only" | undefined;
let generation = 0;
let identity: string | undefined;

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

export async function observeBrowser(): Promise<Observation | undefined> {
  // A read started before the mutation cannot confirm its outcome.
  if (busy) await busy;

  return coordinate();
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

export type ReviewedCodes = { sessionId: string; target: Status };

type RecoveryReviewState = {
  target: Status | undefined;
  update: (value: ReviewedCodes | undefined) => void;
};

export const RecoveryReviewContext = createContext<RecoveryReviewState | null>(null);
export const SessionBoundaryContext = createContext<BoundaryState | null>(null);

export function useRecoveryReview(): RecoveryReviewState | null {
  return useContext(RecoveryReviewContext);
}

export function useBoundary(): BoundaryState {
  const boundary = useContext(SessionBoundaryContext);
  if (!boundary) throw new Error("Missing session boundary");

  return boundary;
}

// Responses begun before a failed verification cannot reopen a private overlay.
export function usePrivateOverlay<T>(closed: T): readonly [T, (value: T) => void] {
  const { overlayVersion: version } = useBoundary();
  const [state, setState] = useState({ value: closed, version });

  return [
    state.version === version ? state.value : closed,
    (value: T) => setState({ value, version }),
  ] as const;
}

export function useSession(): Session {
  const { session } = useBoundary();
  if (!session) throw new Error("Missing authenticated layout");

  return session;
}

export function useBrowserSession(
  session: Session | null,
  serverTime: number,
): BrowserSessionState {
  const container = useRef<HTMLElement>(null);
  const retryButton = useRef<HTMLButtonElement>(null);
  const retry = useRef<() => void>(() => {});
  const [overlayVersion, dismissOverlays] = useState(0);
  const dismissedVersion = useRef(0);
  const [discarded, setDiscarded] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [ready, setReady] = useState(session === null);

  const restoreRetry = useRef(false);
  const sessionId = session?.sessionId;

  useEffect(() => {
    if (identity !== sessionId) {
      reset(sessionId);
    }
    scheduleRenewal(session?.renewAfter ?? null, serverTime);
  }, [sessionId, session?.renewAfter, serverTime]);

  useEffect(() => {
    let active = true;
    const root = container.current;
    let visibilityVersion = 0;
    let pendingVerification: number | undefined;
    let previous: HTMLElement | undefined;

    function hide(): void {
      if (!root || root.hidden) return;
      const focused = document.activeElement;
      previous = focused instanceof HTMLElement && root.contains(focused) ? focused : undefined;
      root.hidden = true;
    }

    function discard(): void {
      dismissedVersion.current++;
      suspend();
      previous = undefined;
      active = false;
      setDiscarded(true);
    }

    function canRestore(): boolean {
      return (
        document.activeElement === document.body || document.activeElement === retryButton.current
      );
    }

    function suspend(): void {
      visibilityVersion++;
      hide();
      reset();
    }

    function isCurrent(version: number): boolean {
      return active && version === visibilityVersion && document.visibilityState === "visible";
    }

    async function reconcile(): Promise<void> {
      const version = visibilityVersion;
      if (!isCurrent(version) || pendingVerification === version) return;
      pendingVerification = version;
      hide();
      try {
        // A lookup from before the tab returned cannot confirm its current credential.
        if (busy) await busy;
        if (!isCurrent(version)) return;
        const result = await coordinate();
        if (isCurrent(version)) applyVerification(result);
      } finally {
        if (pendingVerification === version) pendingVerification = undefined;
      }
    }

    function applyVerification(result: Observation | undefined): void {
      if (result === undefined) {
        const focused = document.activeElement;
        restoreRetry.current = focused === document.body || !!root?.contains(focused);
        // A hidden modal can still make the recovery button inert.
        for (const dialog of root?.querySelectorAll<HTMLDialogElement>("dialog[open]") ?? [])
          dialog.close();
        dismissOverlays(++dismissedVersion.current);
        setHidden(true);

        return;
      }
      if (result?.sessionId !== sessionId) {
        discard();
        if (result) location.replace("/");
        else location.reload();

        return;
      }
      if (root) {
        root.hidden = false;
        setHidden(false);
        setReady(true);
        if (canRestore() && previous?.isConnected && !previous.closest("dialog:not([open])")) {
          previous.focus({ preventScroll: true });
        }
        previous = undefined;
      }
    }

    function restored(event: PageTransitionEvent): void {
      if (event.persisted) location.reload();
    }

    function focus(): void {
      if (document.visibilityState !== "visible") {
        // Invalidate even when the previous verification already concealed the view.
        visibilityVersion++;
        hide();

        return;
      }
      void reconcile();
    }

    function interact(event: Event): void {
      if (
        root?.hidden ||
        !sessionId ||
        !event.isTrusted ||
        document.visibilityState !== "visible" ||
        busy ||
        (!recovery && performance.now() < due)
      )
        return;
      const version = visibilityVersion;
      void coordinate(true).then((result) => {
        if (isCurrent(version) && result !== undefined && result?.sessionId !== sessionId) {
          discard();
          if (result) location.replace("/");
          else location.reload();
        }
      });
    }
    try {
      channel = new BroadcastChannel(channelName);
      channel.onmessage = (event) => {
        if (!signals.some((type) => event.data === type)) return;
        discard();
        if (event.data === "sign-out") location.replace("/sign-in");
        else location.replace("/");
      };
    } catch {
      /* Server validation remains authoritative. */
    }
    // A delayed page response may belong to the account that just signed out.
    retry.current = reconcile;
    if (!ready || document.visibilityState !== "visible") focus();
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
  }, [sessionId, ready]);

  useEffect(() => {
    if (hidden && restoreRetry.current) retryButton.current?.focus({ preventScroll: true });
    restoreRetry.current = false;
  }, [hidden]);

  return {
    container,
    dismissed: () => dismissedVersion.current !== overlayVersion,
    hidden,
    overlayVersion,
    ready: ready && !discarded,
    retry: () => retry.current(),
    retryButton,
  };
}
