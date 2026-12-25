"use client";

import "../styles/globals.css";
import { Theme } from "@astryxdesign/core/theme";
import { NextIntlClientProvider } from "next-intl";
import { defaultThemeSlug, themes } from "@/astryx-themes";
import { RetryPanel } from "@/components/retry-panel";
import messages from "@/messages/en.json";

export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html dir="ltr" lang="en">
      <body>
        <NextIntlClientProvider locale="en" messages={messages}>
          <Theme theme={themes[defaultThemeSlug]}>
            <main>
              <RetryPanel retry={retry} />
            </main>
          </Theme>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
