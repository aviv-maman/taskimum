"use client";
import { type Dispatch, type SetStateAction, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { z } from "zod";
import type { Result } from "@/lib/api/client";
import { type RateLimitOperation, useRateLimits } from "./use-rate-limits";

type FormState = {
  cancelWait: () => void;
  error: (
    result: Extract<Result<never>, { ok: false }>,
    unknown?: string,
    operation?: RateLimitOperation,
  ) => void;
  message: string;
  pending: boolean;
  run: (work: () => Promise<void>, unknown?: string) => Promise<void>;
  seconds: number;
  submitLimited: boolean;
  setMessage: Dispatch<SetStateAction<string>>;
  setWarning: Dispatch<SetStateAction<boolean>>;
  wait: (delay?: number) => void;
  warning: boolean;
};

export function normalizeEmail(input: string): string {
  const value = input.trim().toLowerCase();

  return z.email().safeParse(value).success && value.length <= 254 && value.indexOf("@") <= 64
    ? value
    : "";
}

export function useFormState(address = ""): FormState {
  const t = useTranslations("Auth");
  const [message, setMessage] = useState("");
  const [warning, setWarning] = useState(false);
  const [pending, setPending] = useState(false);
  const running = useRef(false);
  const limits = useRateLimits(address);

  function error(
    result: Extract<Result<never>, { ok: false }>,
    unknown = t("unavailable"),
    operation: RateLimitOperation = "submit",
  ): void {
    if (result.status === 429) {
      limits.limit(operation, result.wait || 30);
    } else if (result.code === "SESSION_CHANGED" || result.status === 401) setMessage(t("stale"));
    else if (result.code === "RECOVERY_CODES_CHANGED") setMessage(t("staleSet"));
    else if (result.status === 409) setMessage(t("changed"));
    else setMessage(unknown);
  }

  async function run(work: () => Promise<void>, unknown = t("unavailable")): Promise<void> {
    if (running.current) return;
    running.current = true;
    setPending(true);
    setWarning(false);
    setMessage("");
    try {
      await work();
    } catch {
      setMessage(unknown);
    } finally {
      running.current = false;
      setPending(false);
    }
  }

  return {
    cancelWait: limits.cancelWait,
    error,
    message: [message, limits.sendLimited && t("sendLimited"), limits.submitLimited && t("limited")]
      .filter(Boolean)
      .join(" "),
    pending,
    run,
    seconds: limits.seconds,
    setMessage,
    setWarning,
    submitLimited: limits.submitLimited,
    wait: limits.wait,
    warning,
  };
}
