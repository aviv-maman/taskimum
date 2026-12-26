"use client";

import type { ReactNode } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { VStack } from "@astryxdesign/core/Stack";
import { Step, Stepper } from "@astryxdesign/core/Stepper";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useTranslations } from "next-intl";
import type { useFormState } from "./form-state";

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
    <VStack align="center" justify="center" minHeight="100%" padding={4}>
      <Card maxWidth="29rem" padding={6} width="100%">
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
  );
}

export function Notice({ message, warning = false }: { message: string; warning?: boolean }) {
  if (warning && message)
    return <Banner isDismissable={false} role="status" status="warning" title={message} />;
  return (
    <Text as="p" role="status">
      {message}
    </Text>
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

function configureOtpInput(input: HTMLInputElement | null) {
  if (!input) return;
  input.maxLength = 6;
  input.required = true;
}

export function Otp({
  value,
  change,
  label,
  state,
}: {
  value: string;
  change: (s: string) => void;
  label?: string;
  state: ReturnType<typeof useFormState>;
}) {
  const t = useTranslations("Auth");
  return (
    <TextInput
      ref={configureOtpInput}
      autoComplete="one-time-code"
      hasAutoCorrect={false}
      hasSpellCheck={false}
      htmlName="code"
      inputMode="numeric"
      isRequired
      label={label ?? t("code")}
      onChange={(next) => {
        state.setCodeError("");
        change(next);
      }}
      type="text"
      value={value}
      {...(state.codeError ? { status: { message: state.codeError, type: "error" as const } } : {})}
    />
  );
}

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
