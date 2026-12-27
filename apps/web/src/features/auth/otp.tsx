"use client";
import type { FC } from "react";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useTranslations } from "next-intl";

function configureOtpInput(input: HTMLInputElement | null): void {
  if (!input) return;
  input.maxLength = 6;
  input.required = true;
}

type OtpProps = Readonly<{
  value: string;
  onChange: (value: string) => void;
  label?: string;
  error: string;
  isDisabled: boolean;
}>;

export const Otp: FC<OtpProps> = ({ value, onChange, label, error, isDisabled }) => {
  const t = useTranslations("Auth");

  return (
    <TextInput
      ref={configureOtpInput}
      autoComplete="one-time-code"
      hasAutoCorrect={false}
      hasSpellCheck={false}
      htmlName="code"
      inputMode="numeric"
      isDisabled={isDisabled}
      isRequired
      label={label ?? t("code")}
      onChange={onChange}
      type="text"
      value={value}
      {...(error ? { status: { message: error, type: "error" as const } } : {})}
    />
  );
};
