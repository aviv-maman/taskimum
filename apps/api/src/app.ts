import { randomUUID } from "node:crypto";
import rateLimit from "@fastify/rate-limit";
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "@fastify/type-provider-zod";
import Fastify from "fastify";
import { z } from "zod";
import manifest from "../../../package.json" with { type: "json" };
import type { ApiEnv } from "./config/env.ts";
import { errorStatus, sendProblem } from "./plugins/errors.ts";
import { ApiLogController, logCompletion, loggerOptions } from "./plugins/logging.ts";

export function buildInfo(env: ApiEnv) {
  return { commit: env.GIT_COMMIT_SHA?.slice(0, 12) ?? null, version: manifest.version };
}

export function buildApp(env: ApiEnv, checkReady?: (signal: AbortSignal) => Promise<void>) {
  const app = Fastify({
    bodyLimit: 1_048_576,
    connectionTimeout: 60_000,
    // Router errors bypass Fastify's usual error and response hooks.
    async frameworkErrors(error, request, reply) {
      const start = performance.now();
      reply.raw.once("finish", () =>
        logCompletion(request, "unmatched", reply.statusCode, performance.now() - start),
      );
      try {
        await request.server.rateLimit().call(request.server, request, reply);
      } catch (limitError) {
        return sendProblem(reply, errorStatus(limitError));
      }
      return sendProblem(reply, errorStatus(error));
    },
    genReqId: () => randomUUID(),
    handlerTimeout: 45_000,
    http2: false,
    logController: new ApiLogController({
      disableRequestLogging: true,
      requestIdLogLabel: "requestId",
    }),
    logger: loggerOptions(env.LOG_LEVEL),
    requestIdHeader: false,
    requestTimeout: 30_000,
    trustProxy: false,
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((error, _request, reply) => {
    sendProblem(reply, errorStatus(error), error);
  });
  app.addHook("onResponse", async (request, reply) => {
    logCompletion(
      request,
      request.routeOptions.url ?? "unmatched",
      reply.statusCode,
      reply.elapsedTime,
    );
  });

  app.register(rateLimit, { global: true, max: 1_000, timeWindow: 60_000 });
  app.register(async (instance) => {
    const api = instance.withTypeProvider<ZodTypeProvider>();
    api.setNotFoundHandler((_request, reply) => {
      sendProblem(reply, 404);
    });
    const limitUnmatched = api.rateLimit();
    api.addHook("onRequest", async (request, reply) => {
      reply.header("cache-control", "no-store");
      // Count unmatched requests before body parsing, including malformed JSON.
      if (request.is404) await limitUnmatched.call(api, request, reply);
    });
    const querystring = z.strictObject({});
    const probe = {
      config: { rateLimit: false },
      schema: { querystring, response: { 200: z.strictObject({ status: z.literal("ok") }) } },
    };
    const healthy = { status: "ok" } as const;
    api.get("/health/live", probe, async () => healthy);
    api.get("/health/ready", probe, async (request, reply) => {
      try {
        await checkReady?.(request.signal);
      } catch {
        sendProblem(reply, 503);
        return reply;
      }
      return healthy;
    });
    api.get(
      "/version",
      {
        schema: {
          querystring,
          response: {
            200: z.strictObject({
              commit: z
                .string()
                .regex(/^[a-f\d]{12}$/i)
                .nullable(),
              version: z.string(),
            }),
          },
        },
      },
      async () => buildInfo(env),
    );
  });

  return app;
}
