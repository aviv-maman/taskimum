import { z } from "zod";

const origin = z
  .string()
  .regex(/^https?:\/\/[^/?#@\\\s]+\/?$/)
  .pipe(z.url({ protocol: /^https?$/ }))
  .transform((value) => new URL(value).origin);

const schema = z.object({
  API_BASE_URL: origin,
  APP_URL: origin,
  GIT_COMMIT_SHA: z
    .string()
    .regex(/^[a-f\d]{40}$/i)
    .optional(),
});
export const webVariableNames = schema.keyof().options;

export class WebEnvironmentError extends Error {}

export function readWebEnv(
  source: NodeJS.ProcessEnv,
): z.infer<typeof schema> & { NODE_ENV: "development" | "production" | "test" } {
  const mode = z
    .enum(["production", "development", "test"])
    .default("development")
    .safeParse(source.NODE_ENV);
  if (!mode.success) throw new WebEnvironmentError("Invalid NODE_ENV");
  const result = schema.safeParse({
    ...source,
    GIT_COMMIT_SHA: source.GIT_COMMIT_SHA?.trim() ? source.GIT_COMMIT_SHA : undefined,
  });
  if (!result.success) {
    const keys = new Set(result.error.issues.map((issue) => issue.path[0]));
    throw new WebEnvironmentError(`Invalid web environment: ${[...keys].join(", ")}`);
  }
  if (mode.data === "production") {
    if (!result.data.APP_URL.startsWith("https://"))
      throw new WebEnvironmentError("APP_URL requires HTTPS in production");
    const api = new URL(result.data.API_BASE_URL);
    if (api.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(api.hostname)) {
      throw new WebEnvironmentError("API_BASE_URL requires HTTPS outside loopback in production");
    }
  }

  return { ...result.data, NODE_ENV: mode.data };
}
