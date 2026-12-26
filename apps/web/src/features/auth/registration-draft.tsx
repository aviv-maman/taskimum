"use client";
import { type FC, type ReactNode, useState } from "react";
import { type Draft, type Mode, RegistrationDraftContext } from "./registration-context";

type RegistrationDraftProps = Readonly<{ children: ReactNode; initial: Mode }>;

export const RegistrationDraft: FC<RegistrationDraftProps> = ({ children, initial }) => {
  const [draft, update] = useState<Draft>({ saved: initial, selection: initial });

  return <RegistrationDraftContext value={{ draft, update }}>{children}</RegistrationDraftContext>;
};
