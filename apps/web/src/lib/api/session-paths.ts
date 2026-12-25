import type { GetCurrentSessionData } from "./generated/types.gen";

export const current = "/api/v1/sessions/current" satisfies GetCurrentSessionData["url"];
export const cleanupPath = `${current}/local-sign-out`;
