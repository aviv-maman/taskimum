import { buildApi, buildInfo } from "./app.ts";
import { EnvironmentError, readEnv } from "./config/env.ts";
import { createDatabase } from "./db/client.ts";
import { initializeOwner } from "./modules/auth/index.ts";

async function start() {
  const env = readEnv();
  const database = createDatabase(env);
  const app = buildApi(env, database);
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
    await database.initialize();
    if (closing) return;
    if (env.NODE_ENV !== "test") {
      await initializeOwner(database.db, env, () => app.log.warn("Initial owner setting ignored"));
    }
    if (closing) return;
    await app.listen({ host: env.HOST, listenTextResolver: () => "API listening", port: env.PORT });
    app.log.info(buildInfo(env), "API started");
  } catch (error) {
    await shutdown();
    if (error instanceof EnvironmentError) throw error;
    throw new Error("API startup failed");
  }
}

start().catch((error: unknown) => {
  const message = error instanceof EnvironmentError ? error.message : "API startup failed";
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
