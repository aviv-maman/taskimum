import { buildApp, buildInfo } from "./app.ts";
import { EnvironmentError, readEnv } from "./config/env.ts";

async function start() {
  const env = readEnv();
  const app = buildApp(env);
  let closing = false;
  async function shutdown() {
    if (closing) return;
    closing = true;
    try {
      await app.close();
    } catch {
      app.log.fatal("API shutdown failed");
      process.exitCode = 1;
    }
  }

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  try {
    await app.listen({ host: env.HOST, listenTextResolver: () => "API listening", port: env.PORT });
    app.log.info(buildInfo(env), "API started");
  } catch {
    await shutdown();
    throw new Error("API startup failed");
  }
}

start().catch((error: unknown) => {
  const message = error instanceof EnvironmentError ? error.message : "API startup failed";
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
