import { createContext } from "react";
import type { GetRegistrationModeResponse } from "@/lib/api/generated/types.gen";

export type Mode = GetRegistrationModeResponse["registrationMode"];
export type Draft = {
  saved: Mode | null;
  selection: Mode | null;
  notice?: string;
  conflict?: boolean;
};
export const DraftContext = createContext<{ draft: Draft; update: (next: Draft) => void } | null>(
  null,
);
