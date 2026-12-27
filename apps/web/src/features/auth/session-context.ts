"use client";
import { createContext, useContext, useState } from "react";
import type {
  GetCurrentSessionResponse as Session,
  RecoveryCodeStatusResponse as Status,
} from "@/lib/api/generated/types.gen";

type BoundaryState = {
  session: Session | null;
  overlayVersion: number;
  dismissed: () => boolean;
  retry: () => void;
};

export type ReviewedCodes = { sessionId: string; target: Status };

type RecoveryReviewState = {
  target: Status | undefined;
  update: (value: ReviewedCodes | undefined) => void;
};

export const RecoveryReviewContext = createContext<RecoveryReviewState | null>(null);
export const SessionBoundaryContext = createContext<BoundaryState | null>(null);

export function useRecoveryReview(): RecoveryReviewState | null {
  return useContext(RecoveryReviewContext);
}

export function useBoundary(): BoundaryState {
  const boundary = useContext(SessionBoundaryContext);
  if (!boundary) throw new Error("Missing session boundary");

  return boundary;
}

// Responses begun before a failed verification cannot reopen a private overlay.
export function usePrivateOverlay<T>(closed: T): readonly [T, (value: T) => void] {
  const { overlayVersion: version } = useBoundary();
  const [state, setState] = useState({ value: closed, version });

  return [
    state.version === version ? state.value : closed,
    (value: T) => setState({ value, version }),
  ] as const;
}

export function useSession(): Session {
  const { session } = useBoundary();
  if (!session) throw new Error("Missing authenticated layout");

  return session;
}
