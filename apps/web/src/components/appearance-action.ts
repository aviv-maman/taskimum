"use server";
import { cookies, headers } from "next/headers";
import { sameOrigin } from "@/lib/api/auth-headers";
import { appearanceScope, storedAppearance } from "@/lib/appearance";
import { getWebEnv } from "@/lib/config/env";
import type { Appearance } from "./app-frame";

export async function saveAppearance(mode: Appearance): Promise<boolean> {
  const { APP_URL } = getWebEnv();
  if (!sameOrigin(await headers(), APP_URL) || storedAppearance(mode) !== mode) return false;
  const system = mode === "system";
  (await cookies()).set({
    ...appearanceScope(APP_URL),
    maxAge: system ? 0 : 31536000,
    value: system ? "" : mode,
  });

  return true;
}
