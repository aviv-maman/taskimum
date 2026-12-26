"use server";
import { headers } from "next/headers";
import { sameOrigin } from "@/lib/api/auth-headers";
import {
  adminPath,
  callApi,
  currentSession,
  failure,
  type Result,
  registrationSetting,
  securityActivity,
} from "@/lib/api/client";
import type {
  GetRegistrationModeResponse,
  ListSecurityEventsResponse,
  UpdateRegistrationModeData,
  UpdateRegistrationModeResponse,
} from "@/lib/api/generated/types.gen";
import { getWebEnv } from "@/lib/config/env";

export async function loadActivity(
  expectedSessionId: string,
): Promise<Result<ListSecurityEventsResponse>> {
  const session = await currentSession();
  if (!session.ok || session.data.sessionId !== expectedSessionId) return failure(401);

  return securityActivity();
}

async function authorizeOwner(
  expectedSessionId: string,
): Promise<ReturnType<typeof failure> | undefined> {
  if (!sameOrigin(await headers(), getWebEnv().APP_URL)) return failure(403);
  const session = await currentSession();
  if (!session.ok) return session;
  if (session.data.sessionId !== expectedSessionId) return failure(401);
  if (!session.data.user.owner || !session.data.user.onboardingComplete) return failure(403);

  return undefined;
}

export async function readRegistration(
  expectedSessionId: string,
): Promise<Result<GetRegistrationModeResponse>> {
  const denied = await authorizeOwner(expectedSessionId);

  return denied ?? callApi(adminPath, registrationSetting);
}

export async function saveRegistration(
  expectedSessionId: string,
  body: UpdateRegistrationModeData["body"],
): Promise<Result<UpdateRegistrationModeResponse>> {
  const denied = await authorizeOwner(expectedSessionId);
  if (denied) return denied;

  return callApi(adminPath satisfies UpdateRegistrationModeData["url"], registrationSetting, {
    body,
    method: "PATCH",
  });
}
