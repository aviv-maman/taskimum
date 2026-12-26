import { readFileSync, writeFileSync } from "node:fs";
import { STATUS_CODES } from "node:http";
import swagger from "@fastify/swagger";
import { jsonSchemaTransform, jsonSchemaTransformObject } from "@fastify/type-provider-zod";
import type { FastifySchema } from "fastify";
import manifest from "../../../package.json" with { type: "json" };
import { buildApi } from "./app.ts";
import { readEnv } from "./config/env.ts";
import { createDatabase } from "./db/client.ts";

// The schema is generated offline. Neither initialize the pool nor read local secrets.
const env = readEnv({
  APP_URL: "http://test.taskimum.localhost:3100",
  DATABASE_URL: "postgresql://taskimum_test_app:synthetic@127.0.0.1:1/taskimum_test",
  NODE_ENV: "test",
  OTP_HMAC_SECRET: Buffer.alloc(32, 1).toString("base64"),
  OTP_RATE_LIMIT_SECRET: Buffer.alloc(32, 2).toString("base64"),
});
// Register Swagger only during offline generation, before Fastify discovers routes.
const app = buildApi(env, createDatabase(env), (server) => {
  server.register(swagger, {
    openapi: {
      info: { title: "Taskimum internal API", version: manifest.version },
      openapi: "3.1.0",
    },
    transform(route): { schema: FastifySchema; url: string } {
      const result = jsonSchemaTransform(route);
      const { response } = result.schema;
      if (response && typeof response === "object") {
        result.schema.response = Object.fromEntries(
          Object.entries(response).map(([status, schema]) => [
            status,
            Number(status) >= 400
              ? {
                  content: { "application/problem+json": { schema } },
                  description: STATUS_CODES[status],
                }
              : schema,
          ]),
        );
      }

      return result;
    },
    transformObject: jsonSchemaTransformObject,
  });
});

try {
  await app.ready();
  const spec = `${JSON.stringify(app.swagger(), null, 2)}\n`;
  if (process.argv.includes("--check")) {
    if (readFileSync("openapi.json", "utf8") !== spec) {
      throw new Error("Stale OpenAPI document. Run pnpm api:spec and pnpm api:types");
    }
  } else {
    writeFileSync("openapi.json", spec);
  }
} finally {
  await app.close();
}
