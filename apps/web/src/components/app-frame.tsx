import type { ReactNode } from "react";
import { AppShell } from "@astryxdesign/core/AppShell";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { HStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { useTranslations } from "next-intl";
import "./app-frame.css";

const modes = ["system", "light", "dark"] as const;
export type Appearance = (typeof modes)[number];

interface AppFrameProps {
  children: ReactNode;
  warning: boolean;
  mode: Appearance;
  onModeChange: (mode: Appearance) => void;
}

export function AppFrame({ children, mode, onModeChange, warning }: AppFrameProps) {
  const t = useTranslations("Common");
  const appearance = useTranslations("Appearance");
  const header = (
    <HStack align="center" className="app-frame-header" gap={4} justify="between" wrap="wrap">
      <a className="app-frame-brand" href="/">
        <span aria-hidden="true" className="app-frame-mark" />
        {t("appName")}
      </a>
      <SegmentedControl
        label={appearance("name")}
        onChange={(value) => {
          const chosen = modes.find((choice) => choice === value);
          if (chosen) onModeChange(chosen);
        }}
        size="md"
        value={mode}
      >
        {modes.map((choice) => (
          <SegmentedControlItem key={choice} label={appearance(choice)} value={choice} />
        ))}
      </SegmentedControl>
      {warning ? (
        <Text as="p" role="status">
          {appearance("failed")}
        </Text>
      ) : null}
    </HStack>
  );

  return (
    <AppShell topNav={header} variant="surface">
      {children}
    </AppShell>
  );
}
