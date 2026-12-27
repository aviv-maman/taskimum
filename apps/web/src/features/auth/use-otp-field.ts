"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";

type OtpField = Readonly<{
  error: string;
  onChange: (value: string) => void;
  reset: () => void;
  setError: (message: string) => void;
  validate: () => boolean;
  value: string;
}>;

export function useOtpField(): OtpField {
  const t = useTranslations("Auth");
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  function onChange(next: string): void {
    setValue(next);
    setError("");
  }

  function validate(): boolean {
    if (/^[0-9]{6}$/.test(value)) return true;
    setError(t("badCode"));

    return false;
  }

  return { error, onChange, reset: () => onChange(""), setError, validate, value };
}
