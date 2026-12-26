import type { ReactElement, ReactNode } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getLocaleDirection } from "@astryxdesign/core/i18n";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { Providers } from "@/components/providers";
import { Completion } from "@/features/auth/completion";
import { appearanceScope, storedAppearance } from "@/lib/appearance";
import { getWebEnv } from "@/lib/config/env";
import "../styles/globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Common");

  return { title: { default: t("appName"), template: `%s · ${t("appName")}` } };
}

type RootLayoutProps = Readonly<{ children: ReactNode }>;

export default async function RootLayout({ children }: RootLayoutProps): Promise<ReactElement> {
  const locale = await getLocale();
  const preferences = await cookies();
  const scope = appearanceScope(getWebEnv().APP_URL);
  const initialMode = storedAppearance(preferences.get(scope.name)?.value);

  return (
    <html
      data-theme={initialMode === "system" ? undefined : initialMode}
      dir={getLocaleDirection(locale)}
      lang={locale}
    >
      <body>
        <NextIntlClientProvider>
          <Providers initialMode={initialMode}>
            <Completion>{children}</Completion>
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
