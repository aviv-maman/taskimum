import "server-only";
import { isIP } from "node:net";
import { getWebEnv } from "../config/env";

// The production proxy must replace every inbound copy and be the only permitted sender.
export function authenticationHeaders(incoming: Headers, env = getWebEnv()) {
  const origin = incoming.get("origin");
  const site = incoming.get("sec-fetch-site");
  if (origin !== env.APP_URL || (site !== null && site !== "same-origin"))
    return { status: 403 } as const;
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
