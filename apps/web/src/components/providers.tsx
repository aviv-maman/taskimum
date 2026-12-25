"use client";

import { type ReactNode, useState } from "react";
import Link from "next/link";
import { InternationalizationProvider } from "@astryxdesign/core/i18n";
import { LinkProvider } from "@astryxdesign/core/Link";
import { Theme } from "@astryxdesign/core/theme";
import { useLocale } from "next-intl";
import { defaultThemeSlug, themes } from "@/astryx-themes";
import { type Appearance, AppFrame } from "./app-frame";

export function Providers({ children }: { children: ReactNode }) {
  const locale = useLocale();
  const [mode, setMode] = useState<Appearance>("system");

  return (
    <InternationalizationProvider locale={locale}>
      <Theme mode={mode} theme={themes[defaultThemeSlug]}>
        <LinkProvider component={Link}>
          <AppFrame mode={mode} onModeChange={setMode}>
            {children}
          </AppFrame>
        </LinkProvider>
      </Theme>
    </InternationalizationProvider>
  );
}
