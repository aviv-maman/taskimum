import "server-only";
import { isIP } from "node:net";
import { getWebEnv } from "../config/env";

export function sameOrigin(incoming: Headers, origin: string): boolean {
  const site = incoming.get("sec-fetch-site");

  return incoming.get("origin") === origin && (site === null || site === "same-origin");
}

// The production proxy must replace every inbound copy and be the only permitted sender.
export function authenticationHeaders(
  incoming: Headers,
  env = getWebEnv(),
):
  | { readonly status: 403 | 503; readonly headers?: never }
  | { readonly status?: never; readonly headers: Headers } {
  const origin = incoming.get("origin");
  const site = incoming.get("sec-fetch-site");
  if (!origin || !sameOrigin(incoming, env.APP_URL)) return { status: 403 } as const;
  const ip = env.NODE_ENV === "production" ? incoming.get("x-taskimum-client-ip") : "127.0.0.1";
  if (!ip || ip.includes("%") || !isIP(ip)) return { status: 503 } as const;
  const headers = new Headers({
    "content-type": "application/json",
    origin,
    "x-taskimum-client-ip": ip,
  });
  if (site) headers.set("sec-fetch-site", site);
  const agent = incoming.get("user-agent");
  if (agent) headers.set("user-agent", agent);

  return { headers } as const;
}
