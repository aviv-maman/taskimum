import { createContext, useContext } from "react";
import type { GetRegistrationModeResponse } from "@/lib/api/generated/types.gen";

export type Mode = GetRegistrationModeResponse["registrationMode"];
export type Draft = {
  saved: Mode | null;
  selection: Mode | null;
  notice?: string;
  conflict?: boolean;
};

type RegistrationDraftState = { draft: Draft; update: (next: Draft) => void };

export const RegistrationDraftContext = createContext<RegistrationDraftState | null>(null);

export function useRegistrationDraft(): RegistrationDraftState {
  const context = useContext(RegistrationDraftContext);
  if (!context) throw new Error("Missing registration draft");

  return context;
}
