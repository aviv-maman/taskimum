"use server";
import { currentSession, failure, type Result, securityActivity } from "@/lib/api/client";
import type { ListSecurityEventsResponse } from "@/lib/api/generated/types.gen";

export async function loadActivity(
  expectedSessionId: string,
): Promise<Result<ListSecurityEventsResponse>> {
  const session = await currentSession();
  if (!session.ok || session.data.sessionId !== expectedSessionId) return failure(401);

  return securityActivity();
}
