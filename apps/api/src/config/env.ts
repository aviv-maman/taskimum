import { isIP } from "node:net";
import { z } from "zod";

const logLevel = z.enum(["silent", "fatal", "error", "warn", "info", "debug", "trace"]);

const environment = z
  .object({
    APP_URL: z
      .string()
      .regex(/^https?:\/\/[^/?#@\\\s]+\/?$/)
      .pipe(z.url({ protocol: /^https?$/ }))
      .transform((value) => new URL(value).origin),
    GIT_COMMIT_SHA: z
      .string()
      .regex(/^[a-f\d]{40}$/i)
      .optional(),
    HOST: z
      .string()
      .refine((value) => isIP(value) !== 0, "expected an IP address")
      .default("127.0.0.1"),
    LOG_LEVEL: logLevel.optional(),
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.string().regex(/^\d+$/).transform(Number).pipe(z.int().min(1).max(65535)).default(8000),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === "production" && !env.APP_URL.startsWith("https://")) {
      ctx.addIssue({ code: "custom", message: "HTTPS required in production", path: ["APP_URL"] });
    }
    if (env.NODE_ENV !== "production" && env.HOST !== "127.0.0.1") {
      ctx.addIssue({ code: "custom", message: "use 127.0.0.1 locally", path: ["HOST"] });
    }
  });

export const apiVariableNames = environment.keyof().options;

const expectations: Record<keyof typeof environment.shape, string> = {
  APP_URL: "HTTP or HTTPS origin without credentials, path, query or fragment",
  GIT_COMMIT_SHA: "40 hexadecimal digits",
  HOST: "IP address",
  LOG_LEVEL: logLevel.options.join(", "),
  NODE_ENV: "development, test or production",
  PORT: "integer from 1 to 65535",
};

export function readEnv(source: NodeJS.ProcessEnv = process.env) {
  const values = Object.fromEntries(apiVariableNames.map((key) => [key, source[key] || undefined]));
  const result = environment.safeParse(values);
  if (!result.success) {
    const issues = new Set<string>();
    for (const issue of result.error.issues) {
      const key = apiVariableNames.find((name) => name === issue.path[0]);
      if (!key) continue;
      // Only our own fixed messages are safe to print. Zod can include input in diagnostics.
      const reason = issue.code === "custom" ? issue.message : `expected ${expectations[key]}`;
      issues.add(`${key} (${values[key] === undefined ? "required" : reason})`);
    }
    throw new EnvironmentError(`Invalid API environment: ${[...issues].join(", ")}`);
  }
  const env = result.data;
  return { ...env, LOG_LEVEL: env.LOG_LEVEL ?? (env.NODE_ENV === "test" ? "silent" : "info") };
}

export type ApiEnv = ReturnType<typeof readEnv>;

export class EnvironmentError extends Error {}
