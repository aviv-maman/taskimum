"use client";

import { type ReactNode, useState } from "react";
import Link from "next/link";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Theme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import { useTranslations } from "next-intl";
import "./app-frame.css";

type Mode = "system" | "light" | "dark";

export function AppFrame({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>("system");
  const t = useTranslations("Common");
  const appearance = useTranslations("Appearance");

  return (
    <Theme mode={mode} theme={neutralTheme}>
      <div className="app-frame">
        <a className="skip-link" href="#content">
          {t("skip")}
        </a>
        <header className="app-frame-header">
          <Link className="app-frame-brand" href="/">
            <span aria-hidden="true" className="app-frame-mark" />
            {t("appName")}
          </Link>
          <SegmentedControl
            label={appearance("name")}
            onChange={(value) => {
              if (value === "system" || value === "light" || value === "dark") setMode(value);
            }}
            size="md"
            value={mode}
          >
            {(["system", "light", "dark"] as const).map((choice) => (
              <SegmentedControlItem key={choice} label={appearance(choice)} value={choice} />
            ))}
          </SegmentedControl>
        </header>
        <main id="content" tabIndex={-1}>
          {children}
        </main>
      </div>
    </Theme>
  );
}
