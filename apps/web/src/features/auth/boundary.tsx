"use client";
import type { FC, ReactNode } from "react";
import { Section } from "@astryxdesign/core/Section";
import type { GetCurrentSessionResponse as Session } from "@/lib/api/generated/types.gen";
import { SessionBoundaryContext, useBrowserSession } from "./browser-session";
import { Unavailable } from "./unavailable";

type BoundaryProps = Readonly<{
  session: Session | null;
  children: ReactNode;
  serverTime?: number;
  isWorkspaceVerificationEnabled?: boolean;
}>;

export const Boundary: FC<BoundaryProps> = ({
  session,
  children,
  serverTime = 0,
  isWorkspaceVerificationEnabled = false,
}) => {
  const { container, hidden, ready, dismissed, overlayVersion, retryButton, retry } =
    useBrowserSession(session, serverTime, isWorkspaceVerificationEnabled);

  return (
    <SessionBoundaryContext value={{ dismissed, overlayVersion, retry, session }}>
      {hidden ? <Unavailable button={retryButton} onRetry={retry} /> : null}
      <Section ref={container} height="100%" hidden={hidden} padding={0} variant="transparent">
        {ready ? children : null}
      </Section>
    </SessionBoundaryContext>
  );
};
