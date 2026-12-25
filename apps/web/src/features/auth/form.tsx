"use client";
import type { ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { VStack } from "@astryxdesign/core/Stack";
import { Step, Stepper } from "@astryxdesign/core/Stepper";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useTranslations } from "next-intl";
import "./form.css";

export function Panel({
  title,
  children,
  steps,
  step = 0,
}: {
  title: string;
  children: ReactNode;
  steps?: string[];
  step?: number;
}) {
  return (
    <VStack align="center" className="auth-page" justify="center">
      <VStack className="auth-panel">
        <Card padding={6} width="100%">
          <VStack gap={5}>
            <Heading level={1}>{title}</Heading>
            {steps ? (
              <Stepper activeStep={step} density="balanced" label={title} orientation="horizontal">
                {steps.map((label, i) => (
                  <Step key={label} label={label} step={i} />
                ))}
              </Stepper>
            ) : null}
            {children}
          </VStack>
        </Card>
      </VStack>
    </VStack>
  );
}

export function Notice({ message }: { message: string }) {
  return (
    <div aria-live="polite" role="status">
      {message ? <Text as="p">{message}</Text> : null}
    </div>
  );
}
export function Email({
  label,
  value,
  change,
  name = "email",
}: {
  label: string;
  value: string;
  change: (s: string) => void;
  name?: string;
}) {
  return (
    <TextInput
      autoComplete="email"
      hasSpellCheck={false}
      htmlName={name}
      isRequired
      label={label}
      onChange={change}
      type="email"
      value={value}
    />
  );
}
export function Otp({
  value,
  change,
  label,
}: {
  value: string;
  change: (s: string) => void;
  label?: string;
}) {
  const t = useTranslations("Auth");
  return (
    <label className="auth-otp">
      {label ?? t("code")}
      <input
        autoComplete="one-time-code"
        inputMode="numeric"
        maxLength={6}
        name="code"
        onChange={(e) => change(e.target.value)}
        required
        spellCheck={false}
        type="text"
        value={value}
      />
    </label>
  );
}

import type { useFormState } from "./form-state";
export function Resend({
  state,
  onClick,
}: {
  state: ReturnType<typeof useFormState>;
  onClick: () => void;
}) {
  const t = useTranslations("Auth");
  return (
    <>
      <Notice message={state.seconds === 0 ? t("ready") : ""} />
      <Button
        isDisabled={state.pending || state.seconds > 0}
        label={state.seconds ? t("wait", { seconds: state.seconds }) : t("resend")}
        onClick={onClick}
        type="button"
        variant="ghost"
      />
    </>
  );
}
