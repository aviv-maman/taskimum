import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import { getWebEnv } from "../config/env";
import { authenticationHeaders } from "./auth-headers";
import type * as Api from "./generated/types.gen";
import { sessionCredential, sessionScope } from "./session-cookie";
import { workspaceErrors } from "./workspace-errors";

const schedule = z.strictObject({ renewAfter: z.iso.datetime().nullable() });
export const sessionSchema = schedule.extend({
  sessionId: z.uuidv7(),
  user: z.strictObject({
    email: z.email(),
    id: z.uuidv7(),
    name: z.string(),
    onboardingComplete: z.boolean(),
    owner: z.boolean(),
  }),
}) satisfies z.ZodType<Api.GetCurrentSessionResponse>;
const available = z.strictObject({
  registrationAvailable: z.boolean(),
}) satisfies z.ZodType<Api.GetRegistrationAvailabilityResponse>;
const status = z.discriminatedUnion("status", [
  z.strictObject({ setVersion: z.uuidv7(), status: z.literal("complete") }),
  z.strictObject({ status: z.literal("unissued") }),
  z.strictObject({ status: z.literal("inconsistent") }),
]) satisfies z.ZodType<Api.RecoveryCodeStatusResponse>;
const list = z.array(
  z.strictObject({
    browserFamily: z.enum(["Chrome", "Firefox", "Safari", "Edge"]).nullable(),
    createdAt: z.iso.datetime(),
    current: z.boolean(),
    expiresAt: z.iso.datetime(),
    ipAddress: z.union([z.ipv4(), z.ipv6()]).nullable(),
    osFamily: z.enum(["Windows", "Android", "iOS", "macOS", "Linux"]).nullable(),
    sessionId: z.uuidv7(),
  }),
) satisfies z.ZodType<Api.ListSessionsResponse>;

const safeError = z.object({
  code: z.enum([
    "INVALID_VERIFICATION_CODE",
    "REAUTHENTICATION_REQUIRED",
    "SESSION_CHANGED",
    "SESSION_STILL_ACTIVE",
    "RECOVERY_CODES_CHANGED",
    "UNAUTHORIZED",
    "FORBIDDEN",
    "VALIDATION_ERROR",
    "RATE_LIMIT_EXCEEDED",
    "CONFLICT",
    "NOT_FOUND",
    "BAD_REQUEST",
  ]),
  errors: z.unknown().optional(),
  status: z.number(),
});
type Failure = {
  ok: false;
  errors?: ReturnType<typeof workspaceErrors>;
  status: number;
  code: z.infer<typeof safeError>["code"] | "UNAVAILABLE";
  wait: number;
};
export type Result<T> = Failure | { ok: true; data: T };

export function failure(status = 503): Failure {
  return {
    code: status === 401 ? "UNAUTHORIZED" : status === 403 ? "FORBIDDEN" : "UNAVAILABLE",
    ok: false,
    status,
    wait: 0,
  };
}

async function acceptCookie(
  response: Response,
  origin: string,
  existing: string | undefined,
  renew: boolean,
): Promise<boolean> {
  const fields = response.headers.getSetCookie();
  const field = fields[0];
  if (!field || fields.length !== 1) return false;
  const [pair, ...attributes] = field.split("; ");
  const scope = sessionScope(origin);
  const value = sessionCredential(pair ?? null, origin);
  const expires = attributes.find((attr) => attr.startsWith("Expires="))?.slice(8);
  if (
    !value ||
    !expires ||
    !Number.isFinite(Date.parse(expires)) ||
    (renew && value !== existing) ||
    !attributes.includes("HttpOnly") ||
    !attributes.includes("Path=/") ||
    !attributes.includes("SameSite=Lax") ||
    attributes.includes("Secure") !== scope.secure ||
    attributes.length !== (scope.secure ? 5 : 4)
  )
    return false;
  (await cookies()).set({ ...scope, expires: new Date(expires), value });

  return true;
}

type Mutation = {
  method: "POST" | "PATCH";
  body: object;
  cookie?: "issue" | "renew" | "remove" | "sign-out";
};

export async function callApi<T>(
  path: string,
  schema: z.ZodType<T>,
  action?: Mutation,
): Promise<Result<T>> {
  const env = getWebEnv();
  const incoming = await headers();
  const origin = env.APP_URL;
  let value = sessionCredential(incoming.get("cookie"), origin);
  if (value === null) return failure(400);
  const scope = sessionScope(origin);
  // A Server Action can replace the validated cookie before rendering this page again.
  if (!action && value) {
    const rendered = (await cookies()).get(scope.name)?.value;
    if (!rendered) return failure(401);
    if (rendered !== value) {
      const replacement = sessionCredential(`${scope.name}=${rendered}`, origin);
      if (replacement !== rendered) return failure(400);
      value = replacement;
    }
  }
  const forwarded = action
    ? authenticationHeaders(new Headers(incoming), env)
    : { headers: new Headers() };
  if (!forwarded.headers) {
    if (action?.cookie === "sign-out" && forwarded.status === 503)
      (await cookies()).set({ ...scope, maxAge: 0, value: "" });

    return failure(forwarded.status);
  }
  if (value) forwarded.headers.set("cookie", `${scope.name}=${value}`);
  try {
    const response = await fetch(new URL(path, env.API_BASE_URL), {
      headers: forwarded.headers,
      method: action?.method ?? "GET",
      ...(action ? { body: JSON.stringify(action.body) } : {}),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(47000),
    });
    const data: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      const error = safeError.safeParse(data);
      if (error.success && error.data.code === "SESSION_STILL_ACTIVE") {
        if (
          action?.cookie === "sign-out" &&
          path === "/api/v1/sessions/current/sign-out" &&
          response.status === 503 &&
          error.data.status === 503
        )
          return { code: "SESSION_STILL_ACTIVE", ok: false, status: 503, wait: 0 };

        return failure();
      }
      const delay = response.headers.get("retry-after");
      const wait =
        delay && /^\d+$/.test(delay)
          ? Number(delay)
          : delay
            ? Math.ceil((Date.parse(delay) - Date.now()) / 1000)
            : 0;
      if (response.status === 429)
        return {
          code: "RATE_LIMIT_EXCEEDED",
          ok: false,
          status: 429,
          wait: Number.isFinite(wait) ? Math.max(0, wait) : 0,
        };
      if (
        !error.success ||
        error.data.status !== response.status ||
        response.status >= 500 ||
        (response.status === 401 && error.data.code !== "UNAUTHORIZED")
      )
        return { ...failure(), wait: Number.isFinite(wait) ? Math.max(0, wait) : 0 };
      const { errors, ...safe } = error.data;
      const details = path.startsWith("/api/v1/workspaces/")
        ? workspaceErrors(safe.status, safe.code, errors)
        : [];

      return { ...safe, ...(details.length ? { errors: details } : {}), ok: false, wait: 0 };
    }
    const result = schema.safeParse(data);
    if (!result.success) return failure();
    if (
      (action?.cookie === "issue" || action?.cookie === "renew") &&
      !(await acceptCookie(response, origin, value, action.cookie === "renew"))
    )
      return failure();
    if (action?.cookie === "remove") (await cookies()).set({ ...scope, maxAge: 0, value: "" });

    return { data: result.data, ok: true };
  } catch {
    return failure();
  } finally {
    if (action?.cookie === "sign-out") (await cookies()).set({ ...scope, maxAge: 0, value: "" });
  }
}
export const currentSession = cache(async () => {
  const value = sessionCredential((await headers()).get("cookie"), getWebEnv().APP_URL);
  if (!value) return failure(value === null ? 400 : 401);

  return callApi(
    "/api/v1/sessions/current" satisfies Api.GetCurrentSessionData["url"],
    sessionSchema,
  );
});

export const registrationAvailable = (): Promise<Result<Api.GetRegistrationAvailabilityResponse>> =>
  callApi(
    "/api/v1/auth/registration-availability" satisfies Api.GetRegistrationAvailabilityData["url"],
    available,
  );

export const recoveryStatus = (): Promise<Result<Api.RecoveryCodeStatusResponse>> =>
  callApi("/api/v1/recovery-codes/status" satisfies Api.RecoveryCodeStatusData["url"], status);

export const listSessions = (): Promise<Result<Api.ListSessionsResponse>> =>
  callApi("/api/v1/sessions" satisfies Api.ListSessionsData["url"], list);

export const registrationSetting = z.strictObject({
  registrationMode: z.enum(["open", "disabled"]),
}) satisfies z.ZodType<Api.GetRegistrationModeResponse>;
export const adminPath = "/api/v1/admin/registration" satisfies Api.GetRegistrationModeData["url"];

export const adminAbout = (): Promise<Result<Api.GetAdminAboutResponse>> =>
  callApi(
    "/api/v1/admin/about" satisfies Api.GetAdminAboutData["url"],
    z.strictObject({
      commit: z
        .string()
        .regex(/^[a-f\d]{12}$/i)
        .nullable(),
      version: z.string(),
    }) satisfies z.ZodType<Api.GetAdminAboutResponse>,
  );

const activity = z.strictObject({
  events: z
    .array(
      list.element
        .pick({ browserFamily: true, createdAt: true, ipAddress: true, osFamily: true })
        .extend({
          eventType: z.enum([
            "sign_in",
            "sign_out",
            "sign_out_all",
            "session_revoke",
            "account_register",
            "email_change",
            "account_recovery",
            "owner_recovery",
            "recovery_codes_regenerate",
            "registration_mode_change",
          ]),
          outcome: z.enum(["success", "failure", "blocked", "unconfirmed"]),
        }),
    )
    .max(10),
  retentionDays: z.int().min(1).max(365),
}) satisfies z.ZodType<Api.ListSecurityEventsResponse>;

export const securityActivity = (): Promise<Result<Api.ListSecurityEventsResponse>> =>
  callApi("/api/v1/users/me/security-events" satisfies Api.ListSecurityEventsData["url"], activity);

export function renewSession(
  body: Api.RenewSessionData["body"],
): Promise<Result<Api.RenewSessionResponse>> {
  return callApi("/api/v1/sessions/current/renew" satisfies Api.RenewSessionData["url"], schedule, {
    body,
    cookie: "renew",
    method: "POST",
  });
}
