import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ApiEnv } from "../../config/env.ts";
import { signInRoutes } from "./auth.routes.ts";
import { createOtpService } from "./auth.service.ts";
import { createDelivery } from "./delivery.ts";
import { signInEvents } from "./security-events.ts";
import { smtpSender } from "./smtp.ts";

// Register only in isolated tests because these routes cannot issue sessions.
export function registerSignIn(
  app: FastifyInstance,
  db: PostgresJsDatabase,
  env: ApiEnv,
  fromNext: (request: FastifyRequest) => boolean,
) {
  const delivery = createDelivery(smtpSender(env.smtp), (outcome) => {
    if (outcome !== "accepted") app.log.warn(`sign_in_email_${outcome}`);
  });
  app.register(signInRoutes, {
    delivery,
    env: { APP_URL: env.APP_URL, NODE_ENV: env.NODE_ENV },
    events: signInEvents(db, () => app.log.warn("Sign-in event unavailable")),
    fromNext,
    service: createOtpService(db, env),
  });
}
