"use client";
import type { FC } from "react";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useTranslations } from "next-intl";
import type { useFormState } from "./form-state";

function configureOtpInput(input: HTMLInputElement | null): void {
  if (!input) return;
  input.maxLength = 6;
  input.required = true;
}

type OtpProps = Readonly<{
  value: string;
  onChange: (value: string) => void;
  label?: string;
  state: ReturnType<typeof useFormState>;
}>;

export const Otp: FC<OtpProps> = ({ value, onChange, label, state }) => {
  const t = useTranslations("Auth");

  return (
    <TextInput
      ref={configureOtpInput}
      autoComplete="one-time-code"
      hasAutoCorrect={false}
      hasSpellCheck={false}
      htmlName="code"
      inputMode="numeric"
      isDisabled={state.pending}
      isRequired
      label={label ?? t("code")}
      onChange={(next) => {
        state.setCodeError("");
        onChange(next);
      }}
      type="text"
      value={value}
      {...(state.codeError ? { status: { message: state.codeError, type: "error" as const } } : {})}
    />
  );
};
