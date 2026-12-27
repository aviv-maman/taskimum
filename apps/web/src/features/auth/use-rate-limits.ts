"use client";
import { useEffect, useState } from "react";

export type RateLimitOperation = "send" | "submit";

type RateLimits = Readonly<{
  cancelWait: () => void;
  limit: (operation: RateLimitOperation, seconds: number) => void;
  seconds: number;
  sendLimited: boolean;
  submitLimited: boolean;
  wait: (seconds?: number) => void;
}>;

type Wait = {
  address: string;
  operation: RateLimitOperation;
  limited: boolean;
  until: number;
};

export function useRateLimits(address: string): RateLimits {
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

  return {
    cancelWait,
    limit: (operation, seconds) => startWait(operation, seconds, true),
    seconds: resend ? Math.max(0, Math.ceil((resend.until - now) / 1000)) : 0,
    sendLimited: resend?.limited ?? false,
    submitLimited,
    wait: (seconds = 60) => startWait("send", seconds, false),
  };
}
