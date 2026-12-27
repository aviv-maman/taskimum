"use client";
import type { FC, ReactNode } from "react";
import { Card } from "@astryxdesign/core/Card";
import { VStack } from "@astryxdesign/core/Stack";
import { Step, Stepper } from "@astryxdesign/core/Stepper";
import { Heading } from "@astryxdesign/core/Text";

type PanelProps = Readonly<{
  title: string;
  children: ReactNode;
  steps?: readonly string[];
  step?: number;
  isOutcome?: boolean;
}>;

function focusOutcome(heading: HTMLHeadingElement | null): void {
  heading?.focus();
}

export const Panel: FC<PanelProps> = ({ title, children, steps, step = 0, isOutcome = false }) => {
  return (
    <VStack align="center" justify="center" minHeight="100%" padding={4}>
      <Card maxWidth="29rem" padding={6} width="100%">
        <VStack gap={5}>
          <Heading level={1} {...(isOutcome ? { ref: focusOutcome, tabIndex: -1 } : {})}>
            {title}
          </Heading>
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
};
