import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ApiEnv } from "../../config/env.ts";
import { signInRoutes } from "./auth.routes.ts";
import { createOtpService } from "./auth.service.ts";
import { createDelivery } from "./delivery.ts";
import { identityRoutes } from "./identity.routes.ts";
import { createIdentityService } from "./identity.service.ts";
import { recoveryRoutes } from "./recovery.routes.ts";
import { createRecoveryService } from "./recovery.service.ts";
import { createRegistrationService } from "./registration.service.ts";
import { authEvents } from "./security-events.ts";
import type { SessionDatabase } from "./session.repository.ts";
import { sessionRoutes } from "./session.routes.ts";
import { createSessionService } from "./session.service.ts";
import { smtpSender } from "./smtp.ts";

export { initializeOwner } from "./registration.service.ts";

export function registerAuthentication(
  app: FastifyInstance,
  db: SessionDatabase,
  env: ApiEnv,
  fromNext: (request: FastifyRequest) => boolean,
) {
  const delivery = createDelivery(smtpSender(env.smtp), (outcome) => {
    if (outcome !== "accepted") app.log.warn(`authentication_email_${outcome}`);
  });
  const sessions = createSessionService(db);
  const settings = { APP_URL: env.APP_URL, NODE_ENV: env.NODE_ENV };
  app.register(sessionRoutes, {
    env: settings,
    events: authEvents(db, (fields) => app.log.warn(fields, "Session event unavailable")),
    fromNext,
    service: sessions,
  });
  app.register(identityRoutes, {
    delivery,
    env: settings,
    events: authEvents(db, () => app.log.warn("Identity event unavailable")),
    fromNext,
    service: createIdentityService(db, env),
    sessions,
  });
  app.register(recoveryRoutes, {
    delivery,
    env: settings,
    events: authEvents(db, () => app.log.warn("Recovery event unavailable")),
    fromNext,
    service: createRecoveryService(db, () => app.log.warn("Inconsistent recovery codes")),
    sessions,
  });
  app.register(signInRoutes, {
    delivery,
    env: settings,
    events: authEvents(db, () => app.log.warn("Sign-in event unavailable")),
    fromNext,
    registration: createRegistrationService(db, env.OTP_RATE_LIMIT_SECRET),
    service: createOtpService(db, env),
    sessions,
  });
}
