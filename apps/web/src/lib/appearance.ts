export function appearanceScope(origin: string) {
  const secure = new URL(origin).protocol === "https:";
  return {
    httpOnly: true,
    name: secure ? "__Host-taskimum.appearance" : "taskimum.appearance",
    path: "/",
    sameSite: "lax",
    secure,
  } as const;
}

export function storedAppearance(value: unknown) {
  return value === "dark" || value === "light" ? value : "system";
}
