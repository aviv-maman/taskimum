import type { ReactNode } from "react";
import Link from "next/link";
import { AppShell } from "@astryxdesign/core/AppShell";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { HStack } from "@astryxdesign/core/Stack";
import { useTranslations } from "next-intl";
import "./app-frame.css";

const modes = ["system", "light", "dark"] as const;
export type Appearance = (typeof modes)[number];

interface AppFrameProps {
  children: ReactNode;
  mode: Appearance;
  onModeChange: (mode: Appearance) => void;
}

export function AppFrame({ children, mode, onModeChange }: AppFrameProps) {
  const t = useTranslations("Common");
  const appearance = useTranslations("Appearance");
  const header = (
    <HStack align="center" className="app-frame-header" gap={4} justify="between" wrap="wrap">
      <Link className="app-frame-brand" href="/">
        <span aria-hidden="true" className="app-frame-mark" />
        {t("appName")}
      </Link>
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
    </HStack>
  );

  return (
    <AppShell topNav={header} variant="surface">
      {children}
    </AppShell>
  );
}
