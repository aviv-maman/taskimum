"use client";
import { type ReactNode, useState } from "react";
import { type Draft, DraftContext, type Mode } from "./registration-context";

export function RegistrationDraft({ children, initial }: { children: ReactNode; initial: Mode }) {
  const [draft, update] = useState<Draft>({ saved: initial, selection: initial });
  return <DraftContext value={{ draft, update }}>{children}</DraftContext>;
}
