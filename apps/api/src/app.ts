import { randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";
import rateLimit from "@fastify/rate-limit";
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "@fastify/type-provider-zod";
import Fastify, { type FastifyInstance } from "fastify";
import { z } from "zod";
import manifest from "../../../package.json" with { type: "json" };
import type { ApiEnv } from "./config/env.ts";
import type { createDatabase } from "./db/client.ts";
import { handlerTimeout, requestBudget } from "./db/request.ts";
import { backendBuild, registerAuthentication } from "./modules/auth/index.ts";
import { workspaceRoutes } from "./modules/workspaces/index.ts";
import { errorStatus, problem, sendProblem } from "./plugins/errors.ts";
import { ApiLogController, logCompletion, loggerOptions } from "./plugins/logging.ts";

type AppSettings = Pick<ApiEnv, "GIT_COMMIT_SHA" | "LOG_LEVEL">;

export function buildInfo(env: AppSettings): { commit: string | null; version: string } {
  return { commit: env.GIT_COMMIT_SHA?.slice(0, 12) ?? null, version: manifest.version };
}

export function buildApp(
  env: AppSettings,
  checkReady?: (signal: AbortSignal) => Promise<void>,
  registerSpec?: (app: FastifyInstance) => void,
): FastifyInstance {
  const app = Fastify({
    bodyLimit: 1_048_576,
    connectionTimeout: 60_000,
    // Router errors bypass Fastify's usual error and response hooks.
    async frameworkErrors(error, request, reply): Promise<void> {
      const start = performance.now();
      reply.raw.once("finish", () => {
        drainAfterResponse(request.raw);
        logCompletion(request, "unmatched", reply.statusCode, performance.now() - start);
      });
      try {
        await request.server.rateLimit().call(request.server, request, reply);
      } catch (limitError) {
        return sendProblem(reply, errorStatus(limitError));
      }

      return sendProblem(reply, errorStatus(error));
    },
    genReqId: () => randomUUID(),
    handlerTimeout,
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

  function closeIdleOnShutdown(): void {
    if (!app.server.listening) app.server.closeIdleConnections();
  }

  function drainAfterResponse(request: IncomingMessage): void {
    // Shutdown can begin between an early response and the last request body chunk.
    if (request.complete) closeIdleOnShutdown();
    else request.once("end", closeIdleOnShutdown);
  }

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((error, _request, reply) => {
    sendProblem(reply, errorStatus(error), error);
  });
  app.addHook("onResponse", async (request, reply) => {
    drainAfterResponse(request.raw);
    logCompletion(
      request,
      request.routeOptions.url ?? "unmatched",
      reply.statusCode,
      reply.elapsedTime,
    );
  });

  registerSpec?.(app);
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
    const failures = { 400: problem, 500: problem, 503: problem };

    const healthResponse = z.strictObject({ status: z.literal("ok") }).describe("Healthy");

    const probe = (
      operationId: string,
    ): {
      config: { rateLimit: false };
      schema: {
        operationId: string;
        querystring: typeof querystring;
        response: typeof failures & { 200: typeof healthResponse };
      };
    } => ({
      config: { rateLimit: false },
      schema: {
        operationId,
        querystring,
        response: {
          200: healthResponse,
          ...failures,
        },
      },
    });
    const healthy = { status: "ok" } as const;
    api.get("/health/live", probe("getLiveness"), async () => healthy);
    api.get("/health/ready", probe("getReadiness"), async (request, reply) => {
      try {
        const budget = requestBudget(request.signal, reply.elapsedTime);
        budget.check();
        await checkReady?.(budget.signal);
        budget.check();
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
          operationId: "getVersion",
          querystring,
          response: {
            200: backendBuild.describe("Build identification"),
            429: problem,
            ...failures,
          },
        },
      },
      async () => buildInfo(env),
    );
  });

  return app;
}

export function buildApi(
  env: ApiEnv,
  database: ReturnType<typeof createDatabase>,
  registerSpec?: (app: FastifyInstance) => void,
): FastifyInstance {
  const app = buildApp(env, database.check, registerSpec);
  // No production sender is trusted until the deployment enforces isolation between hops.
  const auth = registerAuthentication(app, database.db, env, () => false, buildInfo(env));
  app.register(workspaceRoutes, { auth, db: database.db });
  app.addHook("onClose", database.close);

  return app;
}
