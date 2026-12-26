"use client";
import { type FC, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { InternationalizationProvider } from "@astryxdesign/core/i18n";
import { LinkProvider } from "@astryxdesign/core/Link";
import { Theme } from "@astryxdesign/core/theme";
import { useLocale } from "next-intl";
import { defaultThemeSlug, themes } from "@/astryx-themes";
import { type Appearance, AppFrame } from "./app-frame";
import { saveAppearance } from "./appearance-action";
import { GuardedLink } from "./guarded-link";

type ProvidersProps = Readonly<{
  children: ReactNode;
  initialMode: Appearance;
}>;

export const Providers: FC<ProvidersProps> = ({ children, initialMode }) => {
  const locale = useLocale();
  const [mode, setMode] = useState(initialMode);
  const [warning, setWarning] = useState(false);
  const saving = useRef(false);
  const pending = useRef<Appearance | undefined>(undefined);

  // Next can render an earlier Set-Cookie response while a newer choice is pending.
  useLayoutEffect(() => {
    if (mode === initialMode) return;
    if (mode === "system") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", mode);
  }, [mode, initialMode]);

  const handleChange = async (next: Appearance): Promise<void> => {
    setMode(next);
    setWarning(false);
    pending.current = next;
    if (saving.current) return;
    saving.current = true;
    try {
      while (pending.current) {
        const choice = pending.current;
        pending.current = undefined;
        const saved = await saveAppearance(choice).catch(() => false);
        if (!pending.current) setWarning(!saved);
      }
    } finally {
      saving.current = false;
    }
  };

  return (
    <InternationalizationProvider locale={locale}>
      <Theme mode={mode} theme={themes[defaultThemeSlug]}>
        <LinkProvider component={GuardedLink}>
          <AppFrame hasWarning={warning} mode={mode} onModeChange={handleChange}>
            {children}
          </AppFrame>
        </LinkProvider>
      </Theme>
    </InternationalizationProvider>
  );
};
