import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "@playwright/test";
import type { GetCurrentSessionResponse as Session } from "@/lib/api/generated/types.gen";
import { SessionBoundaryContext, useBoundary, useSession } from "./session-context";

function BoundaryReader(): string {
  return String(useBoundary().overlayVersion);
}

function SessionReader(): string {
  return useSession().sessionId;
}

function renderSession(session: Session | null): string {
  const value = { dismissed: () => false, overlayVersion: 0, retry: () => {}, session };
  return renderToStaticMarkup(
    createElement(SessionBoundaryContext, { value }, createElement(SessionReader)),
  );
}

test("boundary access requires its provider", () => {
  expect(() => renderToStaticMarkup(createElement(BoundaryReader))).toThrow(
    "Missing session boundary",
  );
});

test("a public boundary cannot supply an authenticated session", () => {
  expect(() => renderSession(null)).toThrow("Missing authenticated layout");
});

test("an authenticated boundary supplies the current session", () => {
  expect(
    renderSession({
      renewAfter: null,
      sessionId: "current",
      user: {
        email: "user@example.invalid",
        id: "user",
        name: "User",
        onboardingComplete: true,
        owner: false,
      },
    }),
  ).toBe("current");
});
