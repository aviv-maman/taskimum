import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { requestBudget } from "../../db/request.ts";
import { problem, sendProblem } from "../../plugins/errors.ts";
import { params, patch, workspace } from "./workspaces.schemas.ts";
import { type Actor, createWorkspaceService } from "./workspaces.service.ts";

type Options = {
  db: PostgresJsDatabase;
  auth: {
    authenticate: (
      cookie: string | undefined,
      budget: ReturnType<typeof requestBudget>,
    ) => Promise<Actor>;
    mutationError: (request: FastifyRequest) => number | undefined;
    failure: (error: unknown) => number;
  };
};

const querystring = z.strictObject({});
const response = {
  200: workspace,
  400: problem,
  401: problem,
  403: problem,
  429: problem,
  500: problem,
  503: problem,
};
const path = "/api/v1/workspaces";

export async function workspaceRoutes(app: FastifyInstance, { auth, db }: Options): Promise<void> {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const service = createWorkspaceService(db);
  api.addHook("onRequest", async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (request.method === "PATCH") {
      const error = auth.mutationError(request);
      if (error) return sendProblem(reply, error);
    }
  });

  async function read(
    request: FastifyRequest,
    reply: FastifyReply,
    slug?: string,
  ): Promise<{ name: string; slug: string; timeZone: string }> {
    const budget = requestBudget(request.signal, reply.elapsedTime);
    try {
      const actor = await auth.authenticate(request.raw.headers.cookie, budget);
      const row = await service.read(actor, budget, slug);
      if (row) return row;
      if (slug) return sendProblem(reply, 404);
      request.log.warn("Personal workspace missing");

      return sendProblem(reply, 500);
    } catch (error) {
      return sendProblem(reply, auth.failure(error));
    }
  }

  api.get(
    `${path}/personal`,
    { schema: { operationId: "getPersonalWorkspace", querystring, response } },
    (request, reply) => read(request, reply),
  );
  api.get(
    `${path}/:slug`,
    {
      schema: {
        operationId: "getWorkspace",
        params,
        querystring,
        response: { ...response, 404: problem },
      },
    },
    (request, reply) => read(request, reply, request.params.slug),
  );
  api.patch(
    `${path}/:slug`,
    {
      schema: {
        body: patch,
        operationId: "updateWorkspace",
        params,
        querystring,
        response: { ...response, 404: problem, 409: problem, 413: problem, 415: problem },
      },
    },
    async (request, reply) => {
      const budget = requestBudget(request.signal, reply.elapsedTime);
      try {
        const actor = await auth.authenticate(request.raw.headers.cookie, budget);
        const result = await service.save(actor, budget, request.params.slug, request.body);
        if (!result) return sendProblem(reply, 404);
        if ("conflicts" in result) return sendProblem(reply, 409, undefined, result.conflicts);

        return result;
      } catch (error) {
        return sendProblem(reply, auth.failure(error));
      }
    },
  );
}
