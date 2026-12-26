"use client";
import { type FC, type ReactNode, useState } from "react";
import type { GetCurrentSessionResponse as Session } from "@/lib/api/generated/types.gen";
import { Boundary } from "./boundary";
import { RecoveryReviewContext, type ReviewedCodes } from "./browser-session";

type AccountBoundaryProps = Readonly<{
  children: ReactNode;
  session: Session;
  serverTime: number;
  isWorkspaceVerificationEnabled: boolean;
}>;

// A cookie replacement remounts the session subtree. Only a verified recovery
// target may cross that reset, and only within this account and page.
export const AccountBoundary: FC<AccountBoundaryProps> = (props) => {
  const [review, update] = useState<ReviewedCodes>();

  return (
    <RecoveryReviewContext
      value={{
        target: review?.sessionId === props.session.sessionId ? review.target : undefined,
        update,
      }}
    >
      <Boundary key={props.session.sessionId} {...props} />
    </RecoveryReviewContext>
  );
};
