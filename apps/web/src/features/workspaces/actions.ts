"use server";
import { headers } from "next/headers";
import { sameOrigin } from "@/lib/api/auth-headers";
import { currentSession, failure } from "@/lib/api/client";
import type { UpdateWorkspaceData } from "@/lib/api/generated/types.gen";
import { getWebEnv } from "@/lib/config/env";
import { settings } from "./data";

async function authorize(
  sessionId: string,
  slug: string,
): Promise<ReturnType<typeof failure> | undefined> {
  if (typeof slug !== "string") return failure(400);
  if (!sameOrigin(await headers(), getWebEnv().APP_URL)) return failure(403);
  const session = await currentSession();
  if (!session.ok) return session;
  if (sessionId !== session.data.sessionId || !session.data.user.onboardingComplete)
    return failure(403);

  return undefined;
}

export async function readWorkspace(sessionId: string, slug: string): ReturnType<typeof settings> {
  const denied = await authorize(sessionId, slug);

  return denied ?? settings(slug);
}

export async function saveWorkspace(
  sessionId: string,
  slug: string,
  body: UpdateWorkspaceData["body"],
): ReturnType<typeof settings> {
  if (!body) return failure(400);
  const denied = await authorize(sessionId, slug);

  return denied ?? settings(slug, body);
}
