import { STATUS_CODES } from "node:http";
import { hasZodFastifySchemaValidationErrors } from "@fastify/type-provider-zod";
import type { FastifyReply } from "fastify";
import { z } from "zod";

const codes = new Map([
  [400, "BAD_REQUEST"],
  [401, "UNAUTHORIZED"],
  [403, "FORBIDDEN"],
  [404, "NOT_FOUND"],
  [409, "CONFLICT"],
  [413, "PAYLOAD_TOO_LARGE"],
  [414, "URI_TOO_LONG"],
  [415, "UNSUPPORTED_MEDIA_TYPE"],
  [429, "RATE_LIMIT_EXCEEDED"],
  [500, "INTERNAL_SERVER_ERROR"],
  [503, "SERVICE_UNAVAILABLE"],
]);

export const problem = z
  .strictObject({
    code: z.enum([...codes.values(), "VALIDATION_ERROR"]),
    errors: z.array(z.strictObject({ code: z.string(), field: z.string() })).optional(),
    requestId: z.uuid(),
    status: z.int().min(400).max(599),
    title: z.string(),
    type: z.literal("about:blank"),
  })
  .meta({ id: "Problem" });

export function sendProblem(
  reply: FastifyReply,
  status: number,
  error?: unknown,
  conflicts?: ("name" | "timeZone" | "registrationMode")[],
): FastifyReply {
  const errors = hasZodFastifySchemaValidationErrors(error)
    ? error.validation.map((issue) => ({
        code: issue.keyword,
        field:
          issue.instancePath.slice(1).replaceAll("/", ".") || error.validationContext || "request",
      }))
    : undefined;

  return reply
    .code(status)
    .header("cache-control", "no-store")
    .type("application/problem+json")
    .send({
      code: errors ? "VALIDATION_ERROR" : codes.get(status),
      errors: errors ?? conflicts?.map((field) => ({ code: "FIELD_CONFLICT", field })),
      requestId: reply.request.id,
      status,
      title: STATUS_CODES[status],
      type: "about:blank",
    });
}

export function errorStatus(error: unknown): number {
  if (
    error instanceof Error &&
    "statusCode" in error &&
    typeof error.statusCode === "number" &&
    codes.has(error.statusCode)
  ) {
    return error.statusCode;
  }

  return 500;
}
