import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { ApiEnv } from "../../config/env.ts";
import { requestBudget } from "../../db/request.ts";
import { problem, sendProblem } from "../../plugins/errors.ts";
import {
  accepted,
  currentSession,
  type Intent,
  reauthentication,
  registrationAvailability,
  sessionPrecondition,
  signInCodeRequest,
  signInRequest,
} from "./auth.schemas.ts";
import { AuthUnavailable, type OtpService, Throttled } from "./auth.service.ts";
import { deliverySignal, header, mutationError, trustedAddress } from "./auth-http.ts";
import type { Delivery } from "./delivery.ts";
import type { RegistrationService } from "./registration.service.ts";
import { type authEvents, deviceLabels } from "./security-events.ts";
import type { AuthenticatedSession, SessionService } from "./session.service.ts";
import { issueCookie, readSessionCookie } from "./session-cookie.ts";
import { type SessionContext, SessionRejected } from "./session-guard.ts";

type Options = {
  env: Pick<ApiEnv, "APP_URL" | "NODE_ENV">;
  // The deployment must independently isolate Next.js. Never infer this from a forwarded header.
  fromNext: (request: FastifyRequest) => boolean;
  service: OtpService;
  sessions: SessionService;
  registration: RegistrationService;
  delivery: Delivery;
  events: ReturnType<typeof authEvents>;
};

const invalid = "INVALID_VERIFICATION_CODE";
const reauthCodes = "/api/v1/auth/reauthentication-codes";
const reauthSessions = "/api/v1/auth/reauthentications";
const failure = problem.extend({ code: z.union([problem.shape.code, z.literal(invalid)]) });
const errors = {
  400: failure,
  401: problem,
  403: problem,
  409: problem.extend({ code: z.union([problem.shape.code, z.literal("SESSION_CHANGED")]) }),
  413: problem,
  415: problem,
  429: problem,
  500: problem,
  503: problem,
};
const querystring = z.strictObject({});

function unavailable(error: unknown, reply: FastifyReply): FastifyReply {
  if (error instanceof SessionRejected) {
    if (error.code === "SESSION_CHANGED")
      return reply.code(409).type("application/problem+json").send({
        code: error.code,
        requestId: reply.request.id,
        status: 409,
        title: "Conflict",
        type: "about:blank",
      });

    return sendProblem(reply, 401);
  }
  if (error instanceof Throttled) {
    reply.header("retry-after", String(error.seconds));

    return sendProblem(reply, 429);
  }
  if (error instanceof AuthUnavailable) {
    if (error.uncertain) reply.log.warn("Authentication commit unconfirmed");

    return sendProblem(reply, 503);
  }
  throw error;
}

export async function signInRoutes(
  app: FastifyInstance,
  { env, fromNext, service, delivery, events, sessions, registration }: Options,
): Promise<void> {
  const api = app.withTypeProvider<ZodTypeProvider>();
  type Issued = Awaited<ReturnType<typeof sessions.replace>>;
  const pending = new WeakMap<FastifyRequest, Issued>();
  const reauthenticationActors = new WeakMap<FastifyRequest, string>();
  // Attach the credential only after Fastify has serialized a successful response.
  api.addHook("onSend", async (request, reply, payload) => {
    const session = pending.get(request);
    if (!session) return payload;
    pending.delete(request);
    if (reply.raw.headersSent) return payload;
    if (reply.statusCode === 200 && !reply.raw.destroyed && !request.signal.aborted) {
      try {
        reply.header("set-cookie", issueCookie(env.APP_URL, session.token, session.expiresAt));

        return payload;
      } catch {
        reply.removeHeader("set-cookie");
      }
    }
    await session.discard().catch(() => request.log.warn("Undelivered session cleanup failed"));
    if (reply.statusCode === 200) throw new AuthUnavailable(false);

    return payload;
  });

  const trustedIp = (request: FastifyRequest): string | undefined =>
    trustedAddress(request, env, fromNext);

  async function record(
    request: FastifyRequest,
    reply: FastifyReply,
    outcome: "blocked" | "failure" | "success",
    eventType: "account_register" | "sign_in" = "sign_in",
    userId: string | null = null,
  ): Promise<void> {
    const ipAddress = trustedIp(request);
    if (!ipAddress) return;
    await events.record(
      {
        eventType,
        ipAddress,
        outcome,
        requestId: request.id,
        userId,
        ...deviceLabels(header(request, "user-agent") ?? ""),
      },
      requestBudget(request.signal, reply.elapsedTime),
    );
  }
  api.addHook("preClose", async () => delivery.stop());
  api.addHook("onClose", async () => {
    events.close();
    await delivery.close();
  });
  api.addHook("onRequest", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });
  api.addHook("onSend", async (request, reply, payload) => {
    if (reply.statusCode === 429)
      await record(request, reply, "blocked", "sign_in", reauthenticationActors.get(request));

    return payload;
  });
  api.addHook("preParsing", async (request, reply, payload) => {
    const token = readSessionCookie(env.APP_URL, request.raw.headers.cookie);
    const reauth =
      request.routeOptions.url === reauthCodes || request.routeOptions.url === reauthSessions;
    if (token === null) return sendProblem(reply, reauth ? 401 : 400);
    if (request.method === "GET" || request.method === "HEAD") return payload;
    const failure = mutationError(request, env.APP_URL);
    if (failure) return sendProblem(reply, failure);
    if (!trustedIp(request)) return sendProblem(reply, 503);
    if (token && !reauth) {
      try {
        if (await sessions.current(token.digest, requestBudget(request.signal, reply.elapsedTime)))
          return sendProblem(reply, 409);
      } catch (error) {
        return unavailable(error, reply);
      }
    }

    return payload;
  });
  api.get(
    "/api/v1/auth/registration-availability",
    {
      schema: {
        operationId: "getRegistrationAvailability",
        querystring,
        response: {
          200: registrationAvailability,
          400: problem,
          429: problem,
          500: problem,
          503: problem,
        },
      },
    },
    async (request, reply) => {
      try {
        return {
          registrationAvailable: await registration.available(
            requestBudget(request.signal, reply.elapsedTime),
          ),
        };
      } catch (error) {
        return unavailable(error, reply);
      }
    },
  );

  async function sendCode(
    request: FastifyRequest,
    reply: FastifyReply,
    email: string,
    intent: Intent | SessionContext,
  ): Promise<void> {
    const ip = trustedIp(request);
    if (!ip) return sendProblem(reply, 503);
    const slot = delivery.reserve();
    if (!slot) return sendProblem(reply, 503);
    const budget = requestBudget(request.signal, reply.elapsedTime);
    try {
      const message = await service.issue(email, intent, ip, budget);
      if (message) slot.deliver(message, budget.remaining(), deliverySignal(request, reply));
      else slot.hold();
    } catch (error) {
      if (error instanceof AuthUnavailable && error.uncertain) slot.hold();
      else slot.release();

      return unavailable(error, reply);
    }

    return reply.code(202).send({ resendAfterSeconds: 60, status: "accepted" });
  }
  api.post(
    "/api/v1/auth/sign-in-codes",
    {
      schema: {
        body: signInCodeRequest,
        operationId: "requestSignInCode",
        querystring,
        response: { 202: accepted, ...errors },
      },
    },
    (request, reply) => sendCode(request, reply, request.body.email, request.body.intent),
  );

  async function initiatingSession(
    request: FastifyRequest,
    reply: FastifyReply,
    expected: string,
  ): Promise<AuthenticatedSession> {
    const token = readSessionCookie(env.APP_URL, request.raw.headers.cookie);
    if (!token) throw new SessionRejected();

    const context = await sessions.authenticate(
      token.digest,
      expected,
      requestBudget(request.signal, reply.elapsedTime),
    );
    reauthenticationActors.set(request, context.userId);

    return context;
  }
  api.post(
    reauthCodes,
    {
      schema: {
        body: sessionPrecondition,
        operationId: "requestReauthenticationCode",
        querystring,
        response: { 202: accepted, ...errors },
      },
    },
    async (request, reply) => {
      try {
        const context = await initiatingSession(request, reply, request.body.expectedSessionId);

        return await sendCode(request, reply, context.email, context);
      } catch (error) {
        return unavailable(error, reply);
      }
    },
  );
  api.post(
    reauthSessions,
    {
      schema: {
        body: reauthentication,
        operationId: "reauthenticate",
        querystring,
        response: { 200: currentSession, ...errors },
      },
    },
    async (request, reply) => {
      try {
        const context = await initiatingSession(request, reply, request.body.expectedSessionId);
        const budget = requestBudget(request.signal, reply.elapsedTime);
        const proof = await service.consume(context.email, context, request.body.code, budget);
        if (proof?.kind !== "sign-in") {
          await record(request, reply, "failure", "sign_in", context.userId);

          return reply.code(400).type("application/problem+json").send({
            code: invalid,
            requestId: request.id,
            status: 400,
            title: "Bad Request",
            type: "about:blank",
          });
        }
        const session = await sessions.replace(
          context,
          proof,
          {
            ipAddress: trustedIp(request) ?? null,
            ...deviceLabels(header(request, "user-agent") ?? ""),
          },
          budget,
        );
        pending.set(request, session);
        await record(request, reply, "success", "sign_in", context.userId);

        return session.metadata;
      } catch (error) {
        return unavailable(error, reply);
      }
    },
  );
  api.post(
    "/api/v1/auth/sessions",
    {
      schema: {
        body: signInRequest,
        operationId: "createSession",
        querystring,
        response: { 200: currentSession, ...errors },
      },
    },
    async (request, reply) => {
      const { email, code, intent, timeZone } = request.body;
      const ipAddress = trustedIp(request);
      if (!ipAddress) return sendProblem(reply, 503);
      const budget = requestBudget(request.signal, reply.elapsedTime);
      try {
        const proof = await service.consume(email, intent, code, budget);
        const identity =
          proof?.kind === "registration"
            ? await registration.register(proof, timeZone, budget)
            : proof;
        if (identity) {
          if (identity.kind === "registered")
            await record(request, reply, "success", "account_register", identity.userId);
          const session = await sessions.signIn(
            identity,
            { ipAddress, ...deviceLabels(header(request, "user-agent") ?? "") },
            budget,
          );
          if (session) {
            pending.set(request, session);
            await record(request, reply, "success", "sign_in", identity.userId);

            return session.metadata;
          }
        }
        await record(
          request,
          reply,
          "failure",
          intent === "register" ? "account_register" : "sign_in",
        );

        return reply.code(400).type("application/problem+json").send({
          code: invalid,
          requestId: request.id,
          status: 400,
          title: "Bad Request",
          type: "about:blank",
        });
      } catch (error) {
        return unavailable(error, reply);
      }
    },
  );
}
