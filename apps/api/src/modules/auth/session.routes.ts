import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { ApiEnv } from "../../config/env.ts";
import { requestBudget } from "../../db/request.ts";
import { problem, sendProblem } from "../../plugins/errors.ts";
import {
  currentSession,
  renewal,
  revocationTarget,
  schedule,
  securityActivity,
  sessionList,
} from "./auth.schemas.ts";
import { AuthUnavailable } from "./auth.service.ts";
import { header, mutationError, trustedAddress } from "./auth-http.ts";
import { type authEvents, deviceLabels } from "./security-events.ts";
import type { Revocation, SessionService } from "./session.service.ts";
import { issueCookie, readSessionCookie, removeCookie } from "./session-cookie.ts";

type Options = {
  env: Pick<ApiEnv, "APP_URL" | "NODE_ENV" | "SECURITY_EVENT_RETENTION_DAYS">;
  service: SessionService;
  events: ReturnType<typeof authEvents>;
  fromNext: (request: FastifyRequest) => boolean;
};
const empty = z.strictObject({});
const confirmed = z.strictObject({ confirmed: z.literal(true) });
const revoked = z.strictObject({ revoked: z.literal(true) });
const errors = {
  400: problem,
  401: problem,
  403: problem,
  404: problem,
  413: problem,
  415: problem,
  429: problem,
  500: problem,
  503: problem,
};

export async function sessionRoutes(
  app: FastifyInstance,
  { env, service, events, fromNext }: Options,
): Promise<void> {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const origin = env.APP_URL;

  const read = (request: FastifyRequest): ReturnType<typeof readSessionCookie> =>
    readSessionCookie(origin, request.raw.headers.cookie);
  api.addHook("onClose", async () => events.close());
  api.addHook("onRequest", async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (request.method === "POST") {
      const failure = mutationError(request, origin);
      if (failure) return sendProblem(reply, failure);
    }
  });
  api.setErrorHandler((error, request, reply) => {
    if (error instanceof AuthUnavailable) {
      if (error.uncertain) request.log.warn("Session commit unconfirmed");

      return sendProblem(reply, 503);
    }
    throw error;
  });
  api.get(
    "/api/v1/sessions/current",
    {
      schema: {
        operationId: "getCurrentSession",
        querystring: empty,
        response: { 200: currentSession, ...errors },
      },
    },
    async (request, reply) => {
      const token = read(request);
      if (!token) return sendProblem(reply, 401);
      const current = await service.current(
        token.digest,
        requestBudget(request.signal, reply.elapsedTime),
      );

      return current ?? sendProblem(reply, 401);
    },
  );
  api.get(
    "/api/v1/users/me/security-events",
    {
      schema: {
        operationId: "listSecurityEvents",
        querystring: empty,
        response: { 200: securityActivity, ...errors },
      },
    },
    async (request, reply) => {
      const token = read(request);
      if (!token) return sendProblem(reply, 401);
      const result = await service.activity(
        token.digest,
        env.SECURITY_EVENT_RETENTION_DAYS,
        requestBudget(request.signal, reply.elapsedTime),
      );

      return result ? securityActivity.parse(result) : sendProblem(reply, 401);
    },
  );
  api.get(
    "/api/v1/sessions",
    {
      schema: {
        operationId: "listSessions",
        querystring: empty,
        response: { 200: sessionList, ...errors },
      },
    },
    async (request, reply) => {
      const token = read(request);
      if (!token) return sendProblem(reply, 401);
      const result = await service.list(
        token.digest,
        requestBudget(request.signal, reply.elapsedTime),
      );
      if (!result) return sendProblem(reply, 401);

      return sessionList.parse(result);
    },
  );
  api.post(
    "/api/v1/sessions/current/renew",
    {
      schema: {
        body: renewal,
        operationId: "renewSession",
        querystring: empty,
        response: { 200: schedule, ...errors },
      },
    },
    async (request, reply) => {
      const token = read(request);
      if (!token) return sendProblem(reply, 401);
      const result = await service.renew(
        token.digest,
        request.body.mode,
        requestBudget(request.signal, reply.elapsedTime),
      );
      if (!result) return sendProblem(reply, 401);
      reply.header("set-cookie", issueCookie(origin, token.value, result.expiresAt));

      return { renewAfter: result.renewAfter };
    },
  );

  async function revoke(
    request: FastifyRequest,
    reply: FastifyReply,
    action: Revocation,
  ): Promise<{ revoked: true }> {
    const token = read(request);
    if (action.kind !== "individual") reply.header("set-cookie", removeCookie(origin));
    if (!token) return sendProblem(reply, 401);
    const budget = requestBudget(request.signal, reply.elapsedTime);
    const fields = {
      ...deviceLabels(header(request, "user-agent") ?? ""),
      ipAddress: trustedAddress(request, env, fromNext) ?? null,
      requestId: request.id,
    };
    const eventType =
      action.kind === "all"
        ? "sign_out_all"
        : action.kind === "current"
          ? "sign_out"
          : "session_revoke";
    const result = await service.revoke(token.digest, action, budget).catch((error: unknown) => {
      if (!(error instanceof AuthUnavailable)) throw error;

      return { outcome: "unconfirmed" as const, userId: null };
    });
    if (!result) return sendProblem(reply, 401);
    const { outcome, userId } = result;
    if (outcome === "unconfirmed") {
      if (eventType === "sign_out")
        await events.record({ ...fields, eventType, outcome, userId }, budget);
      else request.log.warn({ eventType }, "Session revocation unconfirmed");

      return sendProblem(reply, 503);
    }
    await events.record(
      { ...fields, eventType, outcome: outcome === "unavailable" ? "blocked" : outcome, userId },
      budget,
    );
    if (outcome === "unavailable") return sendProblem(reply, 404);
    if (outcome === "failure" && action.kind === "current")
      return reply.code(503).type("application/problem+json").send({
        code: "SESSION_STILL_ACTIVE",
        requestId: request.id,
        status: 503,
        title: "Service Unavailable",
        type: "about:blank",
      });
    if (outcome === "failure") return sendProblem(reply, 503);

    return { revoked: true as const };
  }
  const schema = { body: confirmed, querystring: empty, response: { 200: revoked, ...errors } };
  api.post(
    "/api/v1/sessions/current/sign-out",
    {
      schema: {
        ...schema,
        operationId: "signOut",
        response: {
          ...schema.response,
          503: problem.extend({ code: z.enum(["SERVICE_UNAVAILABLE", "SESSION_STILL_ACTIVE"]) }),
        },
      },
    },
    (request, reply) => revoke(request, reply, { kind: "current" }),
  );
  api.post(
    "/api/v1/sessions/sign-out-all",
    { schema: { ...schema, operationId: "signOutAll" } },
    (request, reply) => revoke(request, reply, { kind: "all" }),
  );
  api.post(
    "/api/v1/sessions/:sessionId/revoke",
    { schema: { ...schema, operationId: "revokeSession", params: revocationTarget } },
    (request, reply) =>
      revoke(request, reply, { kind: "individual", target: request.params.sessionId }),
  );
}
