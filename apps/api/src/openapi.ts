import { readFileSync, writeFileSync } from "node:fs";
import { STATUS_CODES } from "node:http";
import swagger from "@fastify/swagger";
import { jsonSchemaTransform, jsonSchemaTransformObject } from "@fastify/type-provider-zod";
import manifest from "../../../package.json" with { type: "json" };
import { buildApp } from "./app.ts";

// Register Swagger only during offline generation, before Fastify discovers routes.
const app = buildApp({ LOG_LEVEL: "silent" }, undefined, (server) => {
  server.register(swagger, {
    openapi: {
      info: { title: "Taskimum internal API", version: manifest.version },
      openapi: "3.1.0",
    },
    transform(route) {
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
