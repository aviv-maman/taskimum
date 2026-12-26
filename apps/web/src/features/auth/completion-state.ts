"use client";

import { createContext, useContext } from "react";
import type { IssueRecoveryCodesResponse } from "@/lib/api/generated/types.gen";

export type Outcome =
  | { kind: "updated"; set: IssueRecoveryCodesResponse | null }
  | { kind: "outActive" | "outUnknown" | "allUnknown" | "unknown" };
export const Show = createContext<(result: Outcome) => void>(() => {
  throw new Error("Missing completion provider");
});

export const useCompletion = () => useContext(Show);
