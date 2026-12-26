"use client";
import type { FC } from "react";
import { TextInput } from "@astryxdesign/core/TextInput";

type EmailProps = Readonly<{
  label: string;
  value: string;
  onChange: (s: string) => void;
  name?: string;
}>;

export const Email: FC<EmailProps> = ({ label, value, onChange, name = "email" }) => {
  return (
    <TextInput
      autoComplete="email"
      hasSpellCheck={false}
      htmlName={name}
      isRequired
      label={label}
      onChange={onChange}
      type="email"
      value={value}
    />
  );
};
