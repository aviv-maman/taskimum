import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { ApiEnv } from "../../config/env.ts";
import { requestBudget } from "../../db/request.ts";
import { sendProblem } from "../../plugins/errors.ts";
import { changeMode, currentMode } from "./administration.service.ts";
import type { Budget } from "./auth.repository.ts";
import { backendBuild, changeRegistration, registrationSetting } from "./auth.schemas.ts";
import { header, trustedAddress } from "./auth-http.ts";
import { errors, protectedHttp } from "./protected-http.ts";
import { deviceLabels } from "./security-events.ts";
import type { SessionDatabase } from "./session.repository.ts";
import type { AuthenticatedSession, SessionService } from "./session.service.ts";
import { readSessionCookie } from "./session-cookie.ts";
import { SessionRejected } from "./session-guard.ts";

type Options = {
  db: SessionDatabase;
  env: Pick<ApiEnv, "APP_URL" | "NODE_ENV">;
  sessions: SessionService;
  fromNext: (request: FastifyRequest) => boolean;
  build: z.infer<typeof backendBuild>;
};

export async function administrationRoutes(
  app: FastifyInstance,
  { db, env, sessions, fromNext, build }: Options,
): Promise<void> {
  const api = app.withTypeProvider<ZodTypeProvider>();
  protectedHttp(app, env.APP_URL);
  const querystring = z.strictObject({});

  async function owner(request: FastifyRequest, budget: Budget): Promise<AuthenticatedSession> {
    const token = readSessionCookie(env.APP_URL, request.raw.headers.cookie);
    if (!token) throw new SessionRejected();
    const actor = await sessions.authenticate(token.digest, undefined, budget);
    if (!actor.owner || !actor.onboardingComplete) throw new SessionRejected("FORBIDDEN");

    return actor;
  }
  api.get(
    "/api/v1/admin/about",
    {
      schema: {
        operationId: "getAdminAbout",
        querystring,
        response: { 200: backendBuild, ...errors },
      },
    },
    async (request, reply) => {
      await owner(request, requestBudget(request.signal, reply.elapsedTime));

      return build;
    },
  );
  const path = "/api/v1/admin/registration";
  const response = { 200: registrationSetting, ...errors };
  api.get(
    path,
    { schema: { operationId: "getRegistrationMode", querystring, response } },
    async (request, reply) => {
      const budget = requestBudget(request.signal, reply.elapsedTime);
      const actor = await owner(request, budget);

      return currentMode(db, actor.userId, budget);
    },
  );
  api.patch(
    path,
    {
      schema: {
        body: changeRegistration,
        operationId: "updateRegistrationMode",
        querystring,
        response,
      },
    },
    async (request, reply) => {
      const budget = requestBudget(request.signal, reply.elapsedTime);
      const actor = await owner(request, budget);
      const ipAddress = trustedAddress(request, env, fromNext);
      if (!ipAddress) return sendProblem(reply, 503);
      const source = {
        ...deviceLabels(header(request, "user-agent") ?? ""),
        ipAddress,
        requestId: request.id,
      };

      return (
        (await changeMode(db, actor, request.body.registrationMode, source, budget)) ??
        sendProblem(reply, 409, undefined, ["registrationMode"])
      );
    },
  );
}
