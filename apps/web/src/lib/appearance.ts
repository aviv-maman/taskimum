import type { Appearance } from "@/components/app-frame";

export function appearanceScope(origin: string): {
  readonly httpOnly: true;
  readonly name: "__Host-taskimum.appearance" | "taskimum.appearance";
  readonly path: "/";
  readonly sameSite: "lax";
  readonly secure: boolean;
} {
  const secure = new URL(origin).protocol === "https:";

  return {
    httpOnly: true,
    name: secure ? "__Host-taskimum.appearance" : "taskimum.appearance",
    path: "/",
    sameSite: "lax",
    secure,
  } as const;
}

export function storedAppearance(value: unknown): Appearance {
  return value === "dark" || value === "light" ? value : "system";
}
