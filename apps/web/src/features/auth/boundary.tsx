"use client";
import type { FC, ReactNode } from "react";
import { Section } from "@astryxdesign/core/Section";
import { useTranslations } from "next-intl";
import type { GetCurrentSessionResponse as Session } from "@/lib/api/generated/types.gen";
import { Notice } from "./notice";
import { SessionBoundaryContext } from "./session-context";
import { Unavailable } from "./unavailable";
import { useBrowserSession } from "./use-browser-session";

type BoundaryProps = Readonly<{
  session: Session | null;
  children: ReactNode;
  serverTime?: number;
}>;

export const Boundary: FC<BoundaryProps> = ({ session, children, serverTime = 0 }) => {
  const t = useTranslations("Auth");
  const { container, hidden, ready, dismissed, overlayVersion, retryButton, retry } =
    useBrowserSession(session, serverTime);

  return (
    <SessionBoundaryContext value={{ dismissed, overlayVersion, retry, session }}>
      {hidden ? <Unavailable button={retryButton} onRetry={retry} /> : null}
      {!ready && !hidden && session ? <Notice message={t("checkingSession")} /> : null}
      <Section ref={container} height="100%" hidden={hidden} padding={0} variant="transparent">
        {ready ? children : null}
      </Section>
    </SessionBoundaryContext>
  );
};
