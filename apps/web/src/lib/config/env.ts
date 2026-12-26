import "server-only";
import { readWebEnv } from "#env-schema";

let settings: ReturnType<typeof readWebEnv> | undefined;

export function getWebEnv(): ReturnType<typeof readWebEnv> {
  settings ??= readWebEnv(process.env);

  return settings;
}
