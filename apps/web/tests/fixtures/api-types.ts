import type {
  GetReadinessData,
  GetReadinessResponse,
  GetVersionErrors,
  GetVersionResponse,
} from "../../src/lib/api/generated/types.gen";

// Compile only. A generator upgrade must preserve both accepted and rejected shapes.
declare function accepts<T>(value: T): void;
type ProblemCode = GetVersionErrors[429]["code"];

accepts<GetReadinessData>({ url: "/health/ready" });
accepts<GetReadinessResponse>({ status: "ok" });
accepts<GetVersionResponse>({ commit: null, version: "0.1.0" });
accepts<ProblemCode>("RATE_LIMIT_EXCEEDED");

// @ts-expect-error The liveness path belongs to another operation.
accepts<GetReadinessData>({ url: "/health/live" });
// @ts-expect-error Readiness has no request body.
accepts<GetReadinessData>({ body: {}, url: "/health/ready" });
// @ts-expect-error Readiness accepts no query parameters.
accepts<GetReadinessData>({ query: { verbose: true }, url: "/health/ready" });
// @ts-expect-error A failed probe cannot be a success response.
accepts<GetReadinessResponse>({ status: "unhealthy" });
// @ts-expect-error A missing build identifier must be represented as null.
accepts<GetVersionResponse>({ version: "0.1.0" });
// @ts-expect-error Only documented problem codes are allowed.
accepts<ProblemCode>("OTHER");
