"use client";
import { type Dispatch, type SetStateAction, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { z } from "zod";
import type { Result } from "@/lib/api/client";

type FormState = {
  cancelWait: () => void;
  codeError: string;
  error: (
    result: Extract<Result<never>, { ok: false }>,
    unknown?: string,
    operation?: "send" | "submit",
  ) => void;
  message: string;
  pending: boolean;
  run: (work: () => Promise<void>, unknown?: string) => Promise<void>;
  seconds: number;
  submitLimited: boolean;
  setCodeError: Dispatch<SetStateAction<string>>;
  setMessage: Dispatch<SetStateAction<string>>;
  setWarning: Dispatch<SetStateAction<boolean>>;
  wait: (delay?: number) => void;
  warning: boolean;
};

type Wait = {
  address: string;
  operation: "send" | "submit";
  limited: boolean;
  until: number;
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
  const [codeError, setCodeError] = useState("");
  const [pending, setPending] = useState(false);
  const running = useRef(false);
  const [waits, setWaits] = useState<Wait[]>([]);
  const [now, setNow] = useState(0);
  const resend = waits.find((item) => item.address === address && item.operation === "send");
  const submitLimited = waits.some(
    (item) => item.address === address && item.operation === "submit",
  );

  function cancelWait(): void {
    setWaits([]);
  }

  // Keep active deadlines in this form only. Sign-in and registration share an address budget.
  function startWait(operation: Wait["operation"], seconds: number, limited: boolean): void {
    const start = performance.now();
    const until = start + seconds * 1000;
    setNow(start);
    setWaits((current) => [
      ...current.filter((item) => item.address !== address || item.operation !== operation),
      { address, limited, operation, until },
    ]);
  }

  useEffect(() => {
    if (!waits.length) return;
    const expiry = Math.min(...waits.map((item) => item.until));
    const timer = setTimeout(
      () => {
        const time = performance.now();
        setNow(time);
        setWaits((current) => current.filter((item) => item.until > time));
      },
      Math.ceil(expiry - performance.now()),
    );
    const countdown = waits.some((item) => item.operation === "send")
      ? setInterval(() => setNow(performance.now()), 500)
      : undefined;

    return () => {
      clearInterval(countdown);
      clearTimeout(timer);
    };
  }, [waits]);

  function error(
    result: Extract<Result<never>, { ok: false }>,
    unknown = t("unavailable"),
    operation: "send" | "submit" = "submit",
  ): void {
    if (result.status === 429) {
      startWait(operation, result.wait || 30, true);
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
    message: [message, resend?.limited && t("sendLimited"), submitLimited && t("limited")]
      .filter(Boolean)
      .join(" "),
    pending,
    run,
    seconds: resend ? Math.max(0, Math.ceil((resend.until - now) / 1000)) : 0,
    setCodeError,
    setMessage,
    setWarning,
    submitLimited,
    wait: (duration = 60) => startWait("send", duration, false),
    warning,
  };
}
