import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { problem, sendProblem } from "../../plugins/errors.ts";
import { AuthUnavailable, Throttled } from "./auth.service.ts";
import { mutationError } from "./auth-http.ts";
import { CodesChanged } from "./recovery.service.ts";
import { SessionRejected } from "./session-guard.ts";

export const errors = {
  400: problem,
  401: problem,
  403: problem.extend({
    code: z.union([problem.shape.code, z.literal("REAUTHENTICATION_REQUIRED")]),
  }),
  409: problem.extend({
    code: z.union([problem.shape.code, z.enum(["SESSION_CHANGED", "RECOVERY_CODES_CHANGED"])]),
  }),
  413: problem,
  415: problem,
  429: problem,
  500: problem,
  503: problem,
};

export function protectedHttp(api: FastifyInstance, origin: string): void {
  api.addHook("onRequest", async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (request.method === "POST" || request.method === "PATCH") {
      const failure = mutationError(request, origin);
      if (failure) return sendProblem(reply, failure);
    }
  });
  api.setErrorHandler((error, request, reply) => {
    if (error instanceof Throttled) {
      reply.header("retry-after", String(error.seconds));

      return sendProblem(reply, 429);
    }
    if (error instanceof AuthUnavailable) {
      if (error.uncertain) request.log.warn("Authentication commit unconfirmed");

      return sendProblem(reply, 503);
    }
    if (!(error instanceof CodesChanged || error instanceof SessionRejected)) throw error;
    const code = error instanceof CodesChanged ? "RECOVERY_CODES_CHANGED" : error.code;
    if (code === "UNAUTHORIZED" || code === "FORBIDDEN")
      return sendProblem(reply, code === "UNAUTHORIZED" ? 401 : 403);
    const status = code === "REAUTHENTICATION_REQUIRED" ? 403 : 409;

    return reply
      .code(status)
      .type("application/problem+json")
      .send({
        code,
        requestId: request.id,
        status,
        title: status === 403 ? "Forbidden" : "Conflict",
        type: "about:blank",
      });
  });
}
