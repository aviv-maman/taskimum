import type { FC, ReactNode } from "react";
import { AppShell } from "@astryxdesign/core/AppShell";
import { Banner } from "@astryxdesign/core/Banner";
import { Icon } from "@astryxdesign/core/Icon";
import { NavIcon } from "@astryxdesign/core/NavIcon";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { TopNav, TopNavHeading } from "@astryxdesign/core/TopNav";
import { useTranslations } from "next-intl";

const modes = ["system", "light", "dark"] as const;
export type Appearance = (typeof modes)[number];

type AppFrameProps = Readonly<{
  children: ReactNode;
  hasWarning: boolean;
  mode: Appearance;
  onModeChange: (mode: Appearance) => void;
}>;

export const AppFrame: FC<AppFrameProps> = ({ children, mode, onModeChange, hasWarning }) => {
  const t = useTranslations("Common");
  const appearance = useTranslations("Appearance");
  const header = (
    <TopNav
      endContent={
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
      }
      heading={
        <TopNavHeading
          heading={t("appName")}
          headingHref="/"
          logo={<NavIcon icon={<Icon icon="check" size="sm" />} />}
        />
      }
      label={t("navigation")}
    />
  );

  return (
    <AppShell
      banner={
        hasWarning ? (
          <Banner
            collapsible={false}
            isDismissable={false}
            role="status"
            status="warning"
            title={appearance("failed")}
          />
        ) : null
      }
      height="auto"
      mobileNav={false}
      topNav={header}
      variant="surface"
    >
      {children}
    </AppShell>
  );
};
