export function destination(value: unknown) {
  if (value === "/admin/about" || value === "/admin/registration") return value;
  if (value === "/settings/profile" || value === "/settings/security") return value;
  if (typeof value === "string" && /^\/workspaces\/ws-[0-9a-f]{24}\/settings$/.test(value))
    return value as `/workspaces/${string}/settings`;
  return "/" as const;
}

export function withDestination(path: "/sign-in" | "/onboarding", value: unknown) {
  const next = destination(value);
  return next === "/" ? path : (`${path}?next=${encodeURIComponent(next)}` as const);
}
