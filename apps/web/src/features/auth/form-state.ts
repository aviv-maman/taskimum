"use client";
import { type Dispatch, type SetStateAction, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { z } from "zod";
import type { Result } from "@/lib/api/client";

type FormState = {
  cancelWait: () => void;
  codeError: string;
  error: (result: Extract<Result<never>, { ok: false }>, unknown?: string) => void;
  message: string;
  pending: boolean;
  run: (work: () => Promise<void>, unknown?: string) => Promise<void>;
  seconds: number;
  setCodeError: Dispatch<SetStateAction<string>>;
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

export function useFormState(): FormState {
  const t = useTranslations("Auth");
  const [message, setMessage] = useState("");
  const [warning, setWarning] = useState(false);
  const [codeError, setCodeError] = useState("");
  const [pending, setPending] = useState(false);
  const running = useRef(false);
  const [seconds, setSeconds] = useState(0);
  const deadline = useRef(0);
  const cooling = seconds > 0;

  function cancelWait(): void {
    deadline.current = 0;
    setSeconds(0);
  }

  function wait(delay = 60): void {
    deadline.current = performance.now() + delay * 1000;
    setSeconds(delay);
  }

  useEffect(() => {
    if (!cooling) return;
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline.current - performance.now()) / 1000));
      setSeconds(remaining);
    }, 500);

    return () => clearInterval(timer);
  }, [cooling]);

  function error(result: Extract<Result<never>, { ok: false }>, unknown = t("unavailable")): void {
    if (result.status === 429) {
      wait(result.wait || 30);
      setMessage(t("limited", { seconds: result.wait || 30 }));
    } else if (result.code === "SESSION_CHANGED" || result.status === 401) setMessage(t("stale"));
    else if (result.code === "RECOVERY_CODES_CHANGED") setMessage(t("staleSet"));
    else if (result.code === "INVALID_VERIFICATION_CODE") setCodeError(t("invalid"));
    else if (result.status === 409) setMessage(t("changed"));
    else setMessage(unknown);
  }

  async function run(work: () => Promise<void>, unknown = t("unavailable")): Promise<void> {
    if (running.current) return;
    running.current = true;
    setPending(true);
    setWarning(false);
    setCodeError("");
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
    cancelWait,
    codeError,
    error,
    message,
    pending,
    run,
    seconds,
    setCodeError,
    setMessage,
    setWarning,
    wait,
    warning,
  };
}
