import { Completion } from "@/features/auth/completion";
import "../styles/globals.css";
import type { ReactNode } from "react";
import type { Metadata } from "next";
import { getLocaleDirection } from "@astryxdesign/core/i18n";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { Providers } from "@/components/providers";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Common");
  return { title: { default: t("appName"), template: `%s · ${t("appName")}` } };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  return (
    <html dir={getLocaleDirection(locale)} lang={locale}>
      <body>
        <NextIntlClientProvider>
          <Providers>
            <Completion>{children}</Completion>
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
