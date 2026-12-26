import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { ApiEnv } from "../../config/env.ts";
import { requestBudget } from "../../db/request.ts";
import {
  confirmOnboarding,
  displayName,
  recoverySet,
  recoveryStatus,
  regenerateCodes,
  repairCodes,
  sessionPrecondition,
} from "./auth.schemas.ts";
import { AuthUnavailable } from "./auth.service.ts";
import { deliverySignal, header, trustedAddress } from "./auth-http.ts";
import type { Delivery } from "./delivery.ts";
import { errors, protectedHttp } from "./protected-http.ts";
import type { IssuedCodes } from "./recovery.repository.ts";
import { type CodeAction, CodesChanged, type RecoveryService } from "./recovery.service.ts";
import { type authEvents, deviceLabels } from "./security-events.ts";
import type { AuthenticatedSession, SessionService } from "./session.service.ts";
import { readSessionCookie } from "./session-cookie.ts";
import { SessionRejected } from "./session-guard.ts";

type Options = {
  env: Pick<ApiEnv, "APP_URL" | "NODE_ENV">;
  events: ReturnType<typeof authEvents>;
  sessions: SessionService;
  service: RecoveryService;
  delivery: Delivery;
  fromNext: (request: FastifyRequest) => boolean;
};
const querystring = z.strictObject({});
const response = { 200: recoverySet, ...errors };

export async function recoveryRoutes(
  app: FastifyInstance,
  { env, events, sessions, service, delivery, fromNext }: Options,
): Promise<void> {
  const api = app.withTypeProvider<ZodTypeProvider>();
  api.addHook("onClose", async () => events.close());
  protectedHttp(app, env.APP_URL);

  async function authenticate(
    request: FastifyRequest,
    reply: FastifyReply,
    expected?: string,
  ): Promise<{
    budget: ReturnType<typeof requestBudget>;
    context: AuthenticatedSession;
  }> {
    const token = readSessionCookie(env.APP_URL, request.raw.headers.cookie);
    if (!token) throw new SessionRejected();
    const budget = requestBudget(request.signal, reply.elapsedTime);
    const context = await sessions.authenticate(token.digest, expected, budget);

    return { budget, context };
  }

  api.get(
    "/api/v1/recovery-codes/status",
    {
      schema: {
        operationId: "recoveryCodeStatus",
        querystring,
        response: { 200: recoveryStatus, ...errors },
      },
    },
    async (request, reply) => {
      const { context, budget } = await authenticate(request, reply);

      return service.status(context, budget);
    },
  );

  async function write(
    request: FastifyRequest,
    reply: FastifyReply,
    action: CodeAction,
    expected?: string,
  ): Promise<IssuedCodes> {
    const { context, budget } = await authenticate(request, reply, expected);
    if (action.kind === "issue") return service.write(context, action, budget);

    const record = (outcome: "blocked" | "success" | "failure"): Promise<void> =>
      events.record(
        {
          ...deviceLabels(header(request, "user-agent") ?? ""),
          eventType: "recovery_codes_regenerate",
          ipAddress: trustedAddress(request, env, fromNext) ?? null,
          outcome,
          requestId: request.id,
          userId: context.userId,
        },
        budget,
      );
    const result = await service.write(context, action, budget).catch(async (error: unknown) => {
      if (error instanceof SessionRejected || error instanceof CodesChanged)
        await record("blocked");
      else if (error instanceof AuthUnavailable && !error.uncertain) await record("failure");
      throw error;
    });
    const slot = delivery.reserve();
    if (slot)
      slot.deliver(
        { email: context.email, kind: "codes-replaced", validUntil: performance.now() + 20000 },
        budget.remaining(),
        deliverySignal(request, reply),
      );
    else request.log.warn("Recovery notification unavailable");
    await record("success");

    return result;
  }
  api.post(
    "/api/v1/recovery-codes",
    {
      schema: {
        body: sessionPrecondition,
        operationId: "issueRecoveryCodes",
        querystring,
        response,
      },
    },
    (request, reply) => write(request, reply, { kind: "issue" }, request.body.expectedSessionId),
  );
  api.post(
    "/api/v1/recovery-codes/regenerate",
    {
      schema: {
        body: regenerateCodes,
        operationId: "regenerateRecoveryCodes",
        querystring,
        response,
      },
    },
    (request, reply) => write(request, reply, { kind: "regenerate", ...request.body }),
  );
  api.post(
    "/api/v1/recovery-codes/repair",
    { schema: { body: repairCodes, operationId: "repairRecoveryCodes", querystring, response } },
    (request, reply) =>
      write(
        request,
        reply,
        { confirmed: request.body.confirmed, kind: "repair" },
        request.body.expectedSessionId,
      ),
  );
  api.patch(
    "/api/v1/users/me/display-name",
    {
      schema: {
        body: displayName,
        operationId: "saveDisplayName",
        querystring,
        response: { 200: z.strictObject({ name: z.string() }), ...errors },
      },
    },
    async (request, reply) => {
      const { context, budget } = await authenticate(
        request,
        reply,
        request.body.expectedSessionId,
      );

      return service.rename(context, request.body.name, budget);
    },
  );
  api.post(
    "/api/v1/users/me/onboarding/complete",
    {
      schema: {
        body: z.union([confirmOnboarding, sessionPrecondition]),
        operationId: "completeOnboarding",
        querystring,
        response: { 200: z.strictObject({ onboardingComplete: z.literal(true) }), ...errors },
      },
    },
    async (request, reply) => {
      const { context, budget } = await authenticate(
        request,
        reply,
        request.body.expectedSessionId,
      );

      return service.confirm(
        context,
        "expectedSetVersion" in request.body ? request.body.expectedSetVersion : undefined,
        budget,
      );
    },
  );
}
