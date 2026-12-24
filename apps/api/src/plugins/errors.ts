import { STATUS_CODES } from "node:http";
import { hasZodFastifySchemaValidationErrors } from "@fastify/type-provider-zod";
import type { FastifyReply } from "fastify";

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

export function sendProblem(reply: FastifyReply, status: number, error?: unknown) {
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
      errors,
      requestId: reply.request.id,
      status,
      title: STATUS_CODES[status],
      type: "about:blank",
    });
}

export function errorStatus(error: unknown) {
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
