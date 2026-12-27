"use client";
import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { historyPosition } from "@/lib/history";
import { isCurrentSession } from "./browser-session";
import { useSession } from "./session-context";

export function useUnsavedChanges(dirty: boolean): void {
  const { sessionId } = useSession();
  const t = useTranslations("Common");

  useEffect(() => {
    if (!dirty) return;

    function warn(event: BeforeUnloadEvent): void {
      if (isCurrentSession(sessionId)) event.preventDefault();
    }
    const path = location.pathname;
    let index = historyPosition();
    let restoring = false;

    function leave(event: Event): void {
      if (isCurrentSession(sessionId) && !window.confirm(t("leave"))) event.preventDefault();
    }

    function traverse(event: Event): void {
      if (!isCurrentSession(sessionId)) return;
      if (location.pathname === path) {
        index = historyPosition();
        if (restoring) {
          restoring = false;
          event.preventDefault();
        }

        return;
      }
      leave(event);
      if (!event.defaultPrevented) return;
      restoring = true;
      const current = historyPosition();
      if (index !== current) history.go(index - current);
      else history.forward();
    }

    window.addEventListener("taskimum:leave", leave);
    window.addEventListener("beforeunload", warn);
    window.addEventListener("taskimum:traverse", traverse);

    return () => {
      window.removeEventListener("taskimum:leave", leave);
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("taskimum:traverse", traverse);
    };
  }, [dirty, sessionId, t]);
}
