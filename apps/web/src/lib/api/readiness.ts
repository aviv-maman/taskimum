import "server-only";
import { z } from "zod";
import { getWebEnv } from "../config/env";
import type { GetReadinessData, GetReadinessResponse } from "./generated/types.gen";

const path: GetReadinessData["url"] = "/health/ready";
const ready = z.strictObject({ status: z.literal("ok") }) satisfies z.ZodType<GetReadinessResponse>;

// Internal server diagnostic. Never relay probe responses to a browser.
export async function checkApiReadiness(signal: AbortSignal): Promise<GetReadinessResponse> {
  const response = await fetch(new URL(path, getWebEnv().API_BASE_URL), {
    cache: "no-store",
    redirect: "error",
    signal,
  });
  if (response.status !== 200) {
    await response.body?.cancel();
    throw new Error(`API readiness returned HTTP ${response.status}`);
  }
  // A JSON syntax error can quote part of the private response body.
  const body: unknown = await response.json().catch((error: unknown) => {
    if (error instanceof SyntaxError) return undefined;
    throw error;
  });
  const result = ready.safeParse(body);
  if (!result.success) throw new Error("Unexpected API readiness response");

  return result.data;
}
