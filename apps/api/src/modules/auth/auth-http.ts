import { isIP, SocketAddress } from "node:net";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { ApiEnv } from "../../config/env.ts";

export function canonicalIp(value: string | undefined) {
  if (!value || value.includes("%") || !isIP(value)) return;
  if (isIP(value) === 4) return value;
  return new SocketAddress({ address: value, family: "ipv6" }).address.replace(
    /^::ffff:(?=\d+\.)/,
    "",
  );
}

export function header(request: FastifyRequest, name: string) {
  const values = request.raw.headersDistinct?.[name];
  if (values) return values.length === 1 ? values[0] : null;
  const value = request.headers[name];
  return Array.isArray(value) ? null : value;
}

export function trustedAddress(
  request: FastifyRequest,
  env: Pick<ApiEnv, "NODE_ENV">,
  fromNext: (request: FastifyRequest) => boolean,
) {
  if (env.NODE_ENV !== "production") return "127.0.0.1";
  if (!fromNext(request)) return;
  return canonicalIp(header(request, "x-taskimum-client-ip") ?? undefined);
}

export function mutationError(request: FastifyRequest, origin: string) {
  const site = header(request, "sec-fetch-site");
  if (header(request, "origin") !== origin || (site !== undefined && site !== "same-origin"))
    return 403;
  if (
    !/^application\/json(?:[ \t]*;[ \t]*charset=utf-8)?$/i.test(
      header(request, "content-type") ?? "",
    )
  )
    return 415;
  return undefined;
}

export function deliverySignal(request: FastifyRequest, reply: FastifyReply) {
  const controller = new AbortController();
  const signal = request.signal;

  const cancel = () => controller.abort();
  if (signal.aborted) cancel();
  else {
    signal.addEventListener("abort", cancel, { once: true });
    reply.raw.once("finish", () => signal.removeEventListener("abort", cancel));
  }
  return controller.signal;
}
