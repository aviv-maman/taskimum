import { buildApi, buildInfo } from "./app.ts";
import { EnvironmentError, readEnv } from "./config/env.ts";
import { cleanup, cleanupSchedule } from "./db/cleanup.ts";
import { createDatabase } from "./db/client.ts";
import { initializeOwner } from "./modules/auth/index.ts";

async function start(): Promise<void> {
  const env = readEnv();
  const database = createDatabase(env);
  const app = buildApi(env, database);
  const schedule = cleanupSchedule(
    (acquired) => cleanup(database.db.$client, env.SECURITY_EVENT_RETENTION_DAYS, acquired),
    app.log,
  );
  // Fastify runs onClose hooks in reverse order, before the shared pool closes.
  app.addHook("onClose", schedule.drain);
  let closing = false;

  async function shutdown(): Promise<void> {
    if (closing) return;
    closing = true;
    schedule.stop();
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
      await initializeOwner(database.db, env, (message) => app.log.warn(message));
    }
    if (closing) return;
    await app.listen({ host: env.HOST, listenTextResolver: () => "API listening", port: env.PORT });
    app.log.info(buildInfo(env), "API started");
    if (!closing) schedule.start();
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
