"use client";
import type { FC } from "react";
import { TextInput } from "@astryxdesign/core/TextInput";

type EmailProps = Readonly<{
  label: string;
  value: string;
  onChange: (value: string) => void;
  isDisabled: boolean;
  error: string;
  name?: string;
}>;

export const Email: FC<EmailProps> = ({
  label,
  value,
  onChange,
  name = "email",
  isDisabled,
  error,
}) => {
  return (
    <TextInput
      autoComplete="email"
      hasSpellCheck={false}
      htmlName={name}
      isDisabled={isDisabled}
      isRequired
      label={label}
      onChange={onChange}
      type="email"
      value={value}
      {...(error ? { status: { message: error, type: "error" as const } } : {})}
    />
  );
};
