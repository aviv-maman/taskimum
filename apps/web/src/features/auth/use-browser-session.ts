"use client";
import { type RefObject, useEffect, useRef, useState } from "react";
import type { GetCurrentSessionResponse as Session } from "@/lib/api/generated/types.gen";
import {
  observeBrowser,
  renewIfDue,
  reset,
  type SessionObservation,
  subscribeToSession,
  synchronizeSession,
} from "./browser-session";

type BrowserSessionState = {
  container: RefObject<HTMLElement | null>;
  dismissed: () => boolean;
  hidden: boolean;
  overlayVersion: number;
  ready: boolean;
  retry: () => void;
  retryButton: RefObject<HTMLButtonElement | null>;
};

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
    synchronizeSession(sessionId, session?.renewAfter ?? null, serverTime);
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
        const result = await observeBrowser(() => isCurrent(version));
        if (isCurrent(version)) applyVerification(result);
      } finally {
        if (pendingVerification === version) pendingVerification = undefined;
      }
    }

    function applyVerification(result: SessionObservation | undefined): void {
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
      if (root?.hidden || !sessionId || !event.isTrusted || document.visibilityState !== "visible")
        return;
      const version = visibilityVersion;
      void renewIfDue()?.then((result) => {
        if (isCurrent(version) && result !== undefined && result?.sessionId !== sessionId) {
          discard();
          if (result) location.replace("/");
          else location.reload();
        }
      });
    }

    const unsubscribe = subscribeToSession((signal) => {
      discard();
      if (signal === "sign-out") location.replace("/sign-in");
      else location.replace("/");
    });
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
      unsubscribe();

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
