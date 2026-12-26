import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ApiEnv } from "../../config/env.ts";
import { administrationRoutes } from "./administration.routes.ts";
import type { Budget } from "./auth.repository.ts";
import { signInRoutes } from "./auth.routes.ts";
import { createOtpService } from "./auth.service.ts";
import { mutationError } from "./auth-http.ts";
import { createDelivery } from "./delivery.ts";
import { identityRoutes } from "./identity.routes.ts";
import { createIdentityService } from "./identity.service.ts";
import { recoveryRoutes } from "./recovery.routes.ts";
import { createRecoveryService } from "./recovery.service.ts";
import { createRegistrationService } from "./registration.service.ts";
import { authEvents } from "./security-events.ts";
import { type SessionDatabase, sessionTiming } from "./session.repository.ts";
import { sessionRoutes } from "./session.routes.ts";
import { createSessionService } from "./session.service.ts";
import { readSessionCookie } from "./session-cookie.ts";
import { lockIdentity, SessionRejected } from "./session-guard.ts";
import { smtpSender } from "./smtp.ts";

type Authentication = {
  authenticate(cookie: string | undefined, budget: Budget): Promise<Actor>;
  failure: (error: unknown) => 401 | 403 | 503;
  mutationError: (request: FastifyRequest) => 403 | 415 | undefined;
};

type Actor = {
  lock(tx: Parameters<Budget["beforeStatement"]>[0]): Promise<void>;
  recheck(tx: Parameters<Budget["beforeStatement"]>[0]): Promise<void>;
  userId: string;
};

export { backendBuild } from "./auth.schemas.ts";
export { initializeOwner } from "./registration.service.ts";

export function registerAuthentication(
  app: FastifyInstance,
  db: SessionDatabase,
  env: ApiEnv,
  fromNext: (request: FastifyRequest) => boolean,
  build: { version: string; commit: string | null },
): Authentication {
  const delivery = createDelivery(smtpSender(env.smtp), (outcome) => {
    if (outcome !== "accepted") app.log.warn(`authentication_email_${outcome}`);
  });
  const sessions = createSessionService(db);
  const settings = { APP_URL: env.APP_URL, NODE_ENV: env.NODE_ENV };
  app.register(administrationRoutes, { build, db, env: settings, fromNext, sessions });
  app.register(sessionRoutes, {
    env: { ...settings, SECURITY_EVENT_RETENTION_DAYS: env.SECURITY_EVENT_RETENTION_DAYS },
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
    registration: createRegistrationService(db, env.OTP_RATE_LIMIT_SECRET, (message) =>
      app.log.warn(message),
    ),
    service: createOtpService(db, env),
    sessions,
  });

  return {
    async authenticate(cookie: string | undefined, budget: Budget): Promise<Actor> {
      const token = readSessionCookie(env.APP_URL, cookie);
      if (!token) throw new SessionRejected();
      const context = await sessions.authenticate(token.digest, undefined, budget);
      if (!context.onboardingComplete) throw new SessionRejected("FORBIDDEN");

      return {
        async lock(tx: Parameters<Budget["beforeStatement"]>[0]): Promise<void> {
          const { user } = await lockIdentity(tx, context, budget);
          if (!user.onboardingComplete) throw new SessionRejected("FORBIDDEN");
        },
        async recheck(tx: Parameters<Budget["beforeStatement"]>[0]): Promise<void> {
          // Identity and onboarding are locked. Both expiry deadlines can still pass.
          const [active] = await sessionTiming(tx, context.userId, [context.sessionId], budget);
          if (!active) throw new SessionRejected();
        },
        userId: context.userId,
      };
    },
    failure: (error: unknown) =>
      error instanceof SessionRejected ? (error.code === "FORBIDDEN" ? 403 : 401) : 503,
    mutationError: (request: FastifyRequest) => mutationError(request, env.APP_URL),
  };
}
