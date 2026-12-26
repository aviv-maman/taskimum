"use client";
import type { ReactElement } from "react";
import { VStack } from "@astryxdesign/core/Stack";
import { Theme } from "@astryxdesign/core/theme";
import { NextIntlClientProvider } from "next-intl";
import { defaultThemeSlug, themes } from "@/astryx-themes";
import { RetryPanel } from "@/components/retry-panel";
import messages from "@/messages/en.json";
import "../styles/globals.css";

type GlobalErrorProps = Readonly<{ retry: () => void }>;

export default function GlobalError({ retry }: GlobalErrorProps): ReactElement {
  return (
    <html dir="ltr" lang="en">
      <body>
        <NextIntlClientProvider locale="en" messages={messages}>
          <Theme theme={themes[defaultThemeSlug]}>
            <VStack as="main" padding={4}>
              <RetryPanel onRetry={retry} />
            </VStack>
          </Theme>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
