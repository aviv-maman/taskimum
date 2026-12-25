import { isIP, SocketAddress } from "node:net";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { ApiEnv } from "../../config/env.ts";
import { requestBudget } from "../../db/request.ts";
import { problem, sendProblem } from "../../plugins/errors.ts";
import { issuance, submission } from "./auth.schemas.ts";
import { AuthUnavailable, type createOtpService, Throttled } from "./auth.service.ts";
import type { Delivery } from "./delivery.ts";
import { deviceLabels, type signInEvents } from "./security-events.ts";

type Options = {
  env: Pick<ApiEnv, "APP_URL" | "NODE_ENV">;
  // The deployment must independently isolate Next.js. Never infer this from a forwarded header.
  fromNext: (request: FastifyRequest) => boolean;
  service: ReturnType<typeof createOtpService>;
  delivery: Delivery;
  events: ReturnType<typeof signInEvents>;
};

export function canonicalIp(value: string | undefined) {
  if (!value || value.includes("%") || !isIP(value)) return;
  if (isIP(value) === 4) return value;
  return new SocketAddress({ address: value, family: "ipv6" }).address.replace(
    /^::ffff:(?=\d+\.)/,
    "",
  );
}

function header(request: FastifyRequest, name: string) {
  const values = request.raw.headersDistinct?.[name];
  if (values) return values.length === 1 ? values[0] : null;
  const value = request.headers[name];
  return Array.isArray(value) ? null : value;
}

function deliverySignal(request: FastifyRequest, reply: FastifyReply) {
  const controller = new AbortController();
  const signal = request.signal;
  const cancel = () => controller.abort();
  if (signal.aborted) cancel();
  else {
    signal.addEventListener("abort", cancel, { once: true });
    reply.raw.once("finish", () => signal.removeEventListener("abort", cancel));
  }
  return controller.signal;
}

const invalid = "INVALID_VERIFICATION_CODE";
const failure = problem.extend({ code: z.union([problem.shape.code, z.literal(invalid)]) });
const errors = {
  400: failure,
  403: problem,
  413: problem,
  415: problem,
  429: problem,
  500: problem,
  503: problem,
};
const querystring = z.strictObject({});
const accepted = z.strictObject({
  resendAfterSeconds: z.literal(60),
  status: z.literal("accepted"),
});

function unavailable(error: unknown, reply: FastifyReply) {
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
  { env, fromNext, service, delivery, events }: Options,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  function trustedIp(request: FastifyRequest) {
    if (env.NODE_ENV !== "production") return "127.0.0.1";
    if (!fromNext(request)) return;
    return canonicalIp(header(request, "x-taskimum-client-ip") ?? undefined);
  }
  async function record(
    request: FastifyRequest,
    reply: FastifyReply,
    outcome: "blocked" | "failure",
  ) {
    const ipAddress = trustedIp(request);
    if (!ipAddress) return;
    await events.record(
      {
        ipAddress,
        outcome,
        requestId: request.id,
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
    if (reply.statusCode === 429) await record(request, reply, "blocked");
    return payload;
  });
  api.addHook("preParsing", async (request, reply, payload) => {
    const site = header(request, "sec-fetch-site");
    if (header(request, "origin") !== env.APP_URL || (site !== undefined && site !== "same-origin"))
      return sendProblem(reply, 403);
    if (
      !/^application\/json(?:[ \t]*;[ \t]*charset=utf-8)?$/i.test(
        header(request, "content-type") ?? "",
      )
    )
      return sendProblem(reply, 415);
    if (!trustedIp(request)) return sendProblem(reply, 503);
    return payload;
  });
  api.post(
    "/api/v1/auth/sign-in-codes",
    { schema: { body: issuance, querystring, response: { 202: accepted, ...errors } } },
    async (request, reply) => {
      const ip = trustedIp(request);
      if (!ip) return sendProblem(reply, 503);
      const slot = delivery.reserve();
      if (!slot) return sendProblem(reply, 503);
      const budget = requestBudget(request.signal, reply.elapsedTime);
      try {
        const message = await service.issue(request.body.email, ip, budget);
        if (message) slot.deliver(message, budget.remaining(), deliverySignal(request, reply));
        else slot.hold();
      } catch (error) {
        if (error instanceof AuthUnavailable && error.uncertain) slot.hold();
        else slot.release();
        return unavailable(error, reply);
      }
      return reply.code(202).send({ resendAfterSeconds: 60, status: "accepted" });
    },
  );
  api.post(
    "/api/v1/auth/sessions",
    { schema: { body: submission, querystring, response: errors } },
    async (request, reply) => {
      const { email, code } = request.body;
      try {
        const result = await service.consume(
          email,
          code,
          requestBudget(request.signal, reply.elapsedTime),
        );
        // A valid code stays spent even when session creation is unavailable.
        if (result) return sendProblem(reply, 503);
        await record(request, reply, "failure");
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
