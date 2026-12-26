"use server";
import { headers } from "next/headers";
import { sameOrigin } from "@/lib/api/auth-headers";
import {
  adminPath,
  callApi,
  currentSession,
  failure,
  registrationSetting,
  securityActivity,
} from "@/lib/api/client";
import type { UpdateRegistrationModeData } from "@/lib/api/generated/types.gen";
import { getWebEnv } from "@/lib/config/env";

export async function loadActivity(expectedSessionId: string) {
  const session = await currentSession();
  if (!session.ok || session.data.sessionId !== expectedSessionId) return failure(401);
  return securityActivity();
}

async function authorizeOwner(expectedSessionId: string) {
  if (!sameOrigin(await headers(), getWebEnv().APP_URL)) return failure(403);
  const session = await currentSession();
  if (!session.ok) return session;
  if (session.data.sessionId !== expectedSessionId) return failure(401);
  if (!session.data.user.owner || !session.data.user.onboardingComplete) return failure(403);
  return undefined;
}

export async function readRegistration(expectedSessionId: string) {
  const denied = await authorizeOwner(expectedSessionId);
  return denied ?? callApi(adminPath, registrationSetting);
}

export async function saveRegistration(
  expectedSessionId: string,
  body: UpdateRegistrationModeData["body"],
) {
  const denied = await authorizeOwner(expectedSessionId);
  if (denied) return denied;
  return callApi(adminPath satisfies UpdateRegistrationModeData["url"], registrationSetting, {
    body,
    method: "PATCH",
  });
}
