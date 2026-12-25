import assert from "node:assert/strict";
import { once } from "node:events";
import { connect, createServer } from "node:net";
import type { ApiEnv } from "../../src/config/env.ts";
import { createDatabase } from "../../src/db/client.ts";

export async function lostCommit(env: ApiEnv, skip = 0) {
  assert(env.connection.host === "127.0.0.1" && !env.connection.tls);
  const server = createServer((client) => {
    const upstream = connect(env.connection.port, "127.0.0.1");
    for (const socket of [client, upstream]) {
      socket.on("error", () => socket.destroy());
      socket.on("close", () => {
        client.destroy();
        upstream.destroy();
      });
    }
    client.pipe(upstream);
    // PostgreSQL CommandComplete for COMMIT. Drop the acknowledgement, not the work.
    upstream.on("data", (chunk) => {
      if (chunk.includes("COMMIT\0") && skip-- <= 0) client.destroy();
      else client.write(chunk);
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const bound = server.address();
  assert(bound && typeof bound !== "string");
  const fault = createDatabase({ ...env, connection: { ...env.connection, port: bound.port } });
  return {
    async close() {
      await fault.close();
      server.close();
    },
    db: fault.db,
  };
}
