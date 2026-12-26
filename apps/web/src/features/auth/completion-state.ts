"use client";
import { createContext, useContext } from "react";
import type { IssueRecoveryCodesResponse } from "@/lib/api/generated/types.gen";

export type Outcome =
  | { kind: "updated"; set: IssueRecoveryCodesResponse | null }
  | { kind: "outActive" | "outUnknown" | "allUnknown" | "unknown" };
type ShowCompletion = (result: Outcome) => void;

export const CompletionContext = createContext<ShowCompletion>(() => {
  throw new Error("Missing completion provider");
});

export const useCompletion = (): ShowCompletion => useContext(CompletionContext);
