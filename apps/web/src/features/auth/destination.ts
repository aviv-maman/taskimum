export function destination(value: unknown) {
  if (value === "/settings/profile" || value === "/settings/security") return value;
  return "/" as const;
}

export function withDestination(path: "/sign-in" | "/onboarding", value: unknown) {
  const next = destination(value);
  return next === "/" ? path : (`${path}?next=${encodeURIComponent(next)}` as const);
}
