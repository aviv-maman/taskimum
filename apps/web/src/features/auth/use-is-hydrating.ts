"use client";
import { useSyncExternalStore } from "react";

// Only React changes snapshots, so there are no external updates to subscribe to.
function subscribe(): () => void {
  return () => {};
}

// Keep controls inactive in server HTML and the matching hydration render.
// Client-side navigation can enable them immediately.
export function useIsHydrating(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => false,
    () => true,
  );
}
