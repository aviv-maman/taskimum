import type { ReactNode } from "react";
import { Heading } from "@astryxdesign/core/Heading";
import { Section } from "@astryxdesign/core/Section";
import { VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";

interface StatusPanelProps {
  children: ReactNode;
  detail: string;
  role?: "alert";
  title: string;
}

export function StatusPanel({ children, detail, role, title }: StatusPanelProps) {
  return (
    <Section className="status-panel" padding={0} role={role} variant="transparent">
      <VStack align="center" gap={6}>
        <VStack gap={3}>
          <Heading level={1}>{title}</Heading>
          <Text as="p">{detail}</Text>
        </VStack>
        {children}
      </VStack>
    </Section>
  );
}
