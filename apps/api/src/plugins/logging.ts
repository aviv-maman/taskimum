import { type FastifyBaseLogger, type FastifyRequest, LogController } from "fastify";
import type { ApiEnv } from "../config/env.ts";

// Fastify can interpolate a raw URL or an error message before Pino redacts fields.
export class ApiLogController extends LogController {
  override replyAlreadySent(_error: Error, request: FastifyRequest): void {
    request.log.warn("Discarded a late reply");
  }

  override headersAlreadySent(_error: Error, request: FastifyRequest): void {
    request.log.warn("Response headers already sent");
  }

  override writeHeadError(_error: Error, request: FastifyRequest): void {
    request.log.warn("Could not write response headers");
  }

  override trailerError(_error: Error, request: FastifyRequest): void {
    request.log.debug("Could not write response trailers");
  }

  override onListenHookError(logger: FastifyBaseLogger): void {
    logger.error("API listen hook failed");
  }
}

export function loggerOptions(level: ApiEnv["LOG_LEVEL"]): {
  base: null;
  level: ApiEnv["LOG_LEVEL"];
  redact: { paths: string[]; remove: boolean };
} {
  return {
    base: null,
    level,
    redact: {
      paths: [
        "req",
        "res",
        "err",
        "headers",
        "url",
        "body",
        "query",
        "params",
        "ip",
        "authorization",
        "cookie",
        "password",
        "otp",
        "token",
        "sessionId",
        "accessToken",
        "refreshToken",
        "credentials",
        "cookies",
        "secret",
      ],
      remove: true,
    },
  };
}

export function logCompletion(
  request: FastifyRequest,
  route: string,
  statusCode: number,
  durationMs: number,
): void {
  if (statusCode < 400 && (route === "/health/live" || route === "/health/ready")) return;
  const level = statusCode >= 500 ? "error" : statusCode >= 400 ? "warn" : "info";
  request.log[level](
    { durationMs, method: request.method, route, statusCode },
    "Request completed",
  );
}
