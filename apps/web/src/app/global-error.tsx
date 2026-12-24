"use client";

import "../styles/globals.css";
import { Theme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import { NextIntlClientProvider } from "next-intl";
import { RetryPanel } from "@/components/retry-panel";
import messages from "@/messages/en.json";

export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html lang="en">
      <body>
        <NextIntlClientProvider locale="en" messages={messages}>
          <Theme theme={neutralTheme}>
            <main>
              <RetryPanel retry={retry} />
            </main>
          </Theme>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
