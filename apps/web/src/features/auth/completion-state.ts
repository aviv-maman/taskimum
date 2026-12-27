"use client";
import { createContext, useContext } from "react";
import type { IssueRecoveryCodesResponse } from "@/lib/api/generated/types.gen";

export type Outcome =
  | { kind: "updated"; set: IssueRecoveryCodesResponse | null }
  | { kind: "outActive" | "outUnknown" | "allUnknown" | "unknown" };
type ShowCompletion = (result: Outcome) => void;

export const CompletionContext = createContext<ShowCompletion | null>(null);

export function useCompletion(): ShowCompletion {
  const completion = useContext(CompletionContext);
  if (!completion) throw new Error("Missing completion provider");

  return completion;
}
