import { randomBytes } from "node:crypto";
import { request } from "node:http";
import { authTest, checkPrivate } from "./auth-test";

const name = "taskimum.session_token";
const cleanup = "/api/v1/sessions/current/local-sign-out";

function send(
  base: string,
  path: string,
  cookies: string[],
  method = "GET",
  origin = base,
  site = "same-origin",
) {
  const { port, host } = new URL(base);
  const headers = [
    "Host",
    host,
    "Origin",
    origin,
    "Sec-Fetch-Site",
    site,
    "Content-Type",
    "application/json",
    "X-Taskimum-Action",
    "sign-out",
    ...cookies.flatMap((value) => ["Cookie", value]),
  ];
  return new Promise<{
    status: number | undefined;
    removed: boolean;
    body: string;
    private: boolean;
  }>((resolve, reject) => {
    const client = request({ headers, hostname: "127.0.0.1", method, path, port }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (part) => {
        body += part;
      });
      response.on("end", () => {
        const set = response.headers["set-cookie"];
        resolve({
          body,
          private: response.headers["cache-control"]?.includes("no-store") === true,
          removed:
            set?.length === 1 &&
            set[0]?.startsWith(`${name}=;`) === true &&
            set[0].includes("Max-Age=0"),
          status: response.statusCode,
        });
      });
      response.on("error", reject);
    });
    client.on("error", reject);
    client.end(method === "POST" ? JSON.stringify({ confirmed: true }) : undefined);
  });
}

authTest(
  "Proxy rejects ambiguous credentials before pages, actions and handlers",
  async ({ baseURL }) => {
    if (!baseURL) throw new Error("Missing test origin");
    const first = `${name}=${randomBytes(32).toString("base64url")}`;
    const second = `${name}=${randomBytes(32).toString("base64url")}`;
    for (const cookies of [
      [first, second],
      [second, first],
      [first, first],
      [`${first}; x=yes; ${second}`],
      [`${first}=`],
    ]) {
      for (const [path, method] of [
        ["/", "GET"],
        ["/", "POST"],
        ["/api/v1/sessions/current", "GET"],
        ["/api/v1/sessions/current/renew", "POST"],
      ] as const) {
        await checkPrivate(async () => {
          const result = await send(baseURL, path, cookies, method);
          return result.status === 400 && result.private && !result.removed && !result.body;
        });
      }
    }
    await checkPrivate(
      async () => (await send(baseURL, "/sign-in", ["other=1; other=2", first])).status === 200,
    );
  },
);

authTest(
  "local sign-out only clears ambiguous credentials after a same-origin POST",
  async ({ baseURL }) => {
    if (!baseURL) throw new Error("Missing test origin");
    const pair = `${name}=${randomBytes(32).toString("base64url")}`;
    const bad = [pair, pair];
    await checkPrivate(async () => {
      const blocked = await send(baseURL, cleanup, bad, "POST", "https://example.invalid");
      const crossSite = await send(baseURL, cleanup, bad, "POST", baseURL, "same-site");
      const valid = await send(baseURL, cleanup, [pair], "POST");
      const clean = await send(baseURL, cleanup, bad, "POST");
      return (
        blocked.status === 403 &&
        !blocked.removed &&
        crossSite.status === 403 &&
        !crossSite.removed &&
        valid.status === 400 &&
        !valid.removed &&
        clean.status === 200 &&
        clean.private &&
        clean.removed &&
        clean.body === JSON.stringify({ revocation: "unconfirmed" })
      );
    });
  },
);
