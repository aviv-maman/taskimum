import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { ApiEnv } from "../../config/env.ts";
import { requestBudget } from "../../db/request.ts";
import { problem, sendProblem } from "../../plugins/errors.ts";
import {
  accepted,
  confirmEmailChange,
  confirmRecovery,
  emailChange,
  recoveryRequest,
  recoverySet,
  replacementRequest,
} from "./auth.schemas.ts";
import { AuthUnavailable } from "./auth.service.ts";
import { deliverySignal, header, trustedAddress } from "./auth-http.ts";
import type { Delivery } from "./delivery.ts";
import type { IdentityService } from "./identity.service.ts";
import { errors, protectedHttp } from "./protected-http.ts";
import { type authEvents, deviceLabels } from "./security-events.ts";
import type { SessionService } from "./session.service.ts";
import { readSessionCookie, removeCookie } from "./session-cookie.ts";
import { SessionRejected } from "./session-guard.ts";

type Options = {
  env: Pick<ApiEnv, "APP_URL" | "NODE_ENV">;
  events: ReturnType<typeof authEvents>;
  sessions: SessionService;
  service: IdentityService;
  delivery: Delivery;
  fromNext: (request: FastifyRequest) => boolean;
};
type Input = z.infer<typeof emailChange> | z.infer<typeof recoveryRequest>;
const querystring = z.strictObject({});
const invalid = "INVALID_VERIFICATION_CODE";
const responses = {
  ...errors,
  400: problem.extend({ code: z.union([problem.shape.code, z.literal(invalid)]) }),
};
const issueResponse = { 202: accepted, ...responses };
const confirmation = {
  200: z.strictObject({ changed: z.literal(true), recovery: recoverySet.nullable() }),
  ...responses,
};

export async function identityRoutes(
  app: FastifyInstance,
  { env, events, sessions, service, delivery, fromNext }: Options,
): Promise<void> {
  const api = app.withTypeProvider<ZodTypeProvider>();
  protectedHttp(app, env.APP_URL);
  api.addHook("onClose", async () => events.close());

  async function handle(
    request: FastifyRequest,
    reply: FastifyReply,
    input: Input,
    step: "current" | "new" | "finish",
    code?: string,
  ): Promise<void> {
    const token = readSessionCookie(env.APP_URL, request.raw.headers.cookie);
    const change = "expectedSessionId" in input;
    if (token === null || (!token && change)) return sendProblem(reply, change ? 401 : 400);
    const ip = trustedAddress(request, env, fromNext);
    if (!ip) return sendProblem(reply, 503);
    const budget = requestBudget(request.signal, reply.elapsedTime);
    const slot = step === "finish" ? undefined : delivery.reserve();
    if (step !== "finish" && !slot) return sendProblem(reply, 503);
    const eventType = change ? "email_change" : "account_recovery";
    let userId: string | null = null;

    const record = (outcome: "success" | "failure" | "blocked"): Promise<void> =>
      events.record(
        {
          ...deviceLabels(header(request, "user-agent") ?? ""),
          eventType,
          ipAddress: ip,
          outcome,
          requestId: request.id,
          userId,
        },
        budget,
      );

    async function reject(): Promise<void> {
      await record("failure");

      return reply.code(400).type("application/problem+json").send({
        code: invalid,
        requestId: request.id,
        status: 400,
        title: "Bad Request",
        type: "about:blank",
      });
    }
    try {
      if (!change && token && (await sessions.current(token.digest, budget))) {
        slot?.release();

        return sendProblem(reply, 409);
      }
      const { replacementEmail } = input;
      const flow =
        change && token
          ? {
              ip,
              kind: "email-change-new" as const,
              replacementEmail,
              session: await sessions.authenticate(token.digest, input.expectedSessionId, budget),
            }
          : "email" in input
            ? {
                email: input.email,
                ip,
                kind: "account-recovery" as const,
                recoveryCode: input.recoveryCode,
                replacementEmail,
              }
            : undefined;
      if (!flow) throw new SessionRejected();
      if ("session" in flow) userId = flow.session.userId;
      if (slot) {
        const message = await service.issue(
          step === "current" && flow.kind === "email-change-new"
            ? { ...flow, kind: "email-change-current" }
            : flow,
          budget,
          code,
        );
        if (message === null) {
          slot.release();

          return reject();
        }
        if (message) slot.deliver(message, budget.remaining(), deliverySignal(request, reply));
        else slot.hold();

        return reply.code(202).send({ resendAfterSeconds: 60, status: "accepted" });
      }
      if (!code) throw new Error("Missing identity proof");
      const result = await service.finish(flow, code, budget);
      if (!result) return reject();
      userId = result.userId;
      if (change) reply.header("set-cookie", removeCookie(env.APP_URL));
      const recipients =
        flow.kind === "account-recovery" ? [flow.email, replacementEmail] : [flow.session.email];
      for (const email of recipients) {
        const notification = delivery.reserve();
        if (notification)
          notification.deliver(
            { email, kind: "email-changed", validUntil: performance.now() + 20000 },
            budget.remaining(),
            deliverySignal(request, reply),
          );
        else request.log.warn("Email change notification unavailable");
      }
      await record("success");

      return reply.send(confirmation[200].parse({ changed: true, recovery: result.recovery }));
    } catch (error) {
      if (error instanceof AuthUnavailable && error.uncertain) slot?.hold();
      else {
        slot?.release();
        await record(error instanceof AuthUnavailable ? "failure" : "blocked");
      }
      throw error;
    }
  }

  api.post(
    "/api/v1/auth/account-recovery-codes",
    {
      schema: {
        body: recoveryRequest,
        operationId: "requestAccountRecoveryCode",
        querystring,
        response: issueResponse,
      },
    },
    (r, p) => handle(r, p, r.body, "new"),
  );
  api.post(
    "/api/v1/auth/account-recoveries",
    {
      schema: {
        body: confirmRecovery,
        operationId: "recoverAccount",
        querystring,
        response: confirmation,
      },
    },
    (r, p) => handle(r, p, r.body, "finish", r.body.code),
  );
  api.post(
    "/api/v1/users/me/email-change/current-codes",
    {
      schema: {
        body: emailChange,
        operationId: "verifyCurrentAddress",
        querystring,
        response: issueResponse,
      },
    },
    (r, p) => handle(r, p, r.body, "current"),
  );
  api.post(
    "/api/v1/users/me/email-change/replacement-codes",
    {
      schema: {
        body: replacementRequest,
        operationId: "verifyReplacementAddress",
        querystring,
        response: issueResponse,
      },
    },
    (r, p) => handle(r, p, r.body, "new", "currentCode" in r.body ? r.body.currentCode : undefined),
  );
  api.post(
    "/api/v1/users/me/email-change",
    {
      schema: {
        body: confirmEmailChange,
        operationId: "changeEmail",
        querystring,
        response: confirmation,
      },
    },
    (r, p) => handle(r, p, r.body, "finish", r.body.code),
  );
}
