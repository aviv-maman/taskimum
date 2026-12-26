import "server-only";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { currentSession } from "@/lib/api/client";
import { AccountBoundary, Unavailable } from "./browser";
import { withDestination } from "./destination";

export async function Protected({
  children,
  path,
}: {
  children: ReactNode;
  path:
    | "/"
    | "/onboarding"
    | "/settings/profile"
    | "/settings/security"
    | "/admin/about"
    | "/admin/registration"
    | `/workspaces/${string}/settings`;
}) {
  const session = await currentSession();
  if (!session.ok) {
    if (session.status === 401) redirect(withDestination("/sign-in", path));
    return <Unavailable />;
  }
  if (path !== "/onboarding" && !session.data.user.onboardingComplete)
    redirect(withDestination("/onboarding", path));
  if (path === "/onboarding" && session.data.user.onboardingComplete) redirect("/");
  if (path.startsWith("/admin/") && !session.data.user.owner) redirect("/");
  return (
    <AccountBoundary
      key={session.data.user.id}
      serverTime={Date.now()}
      session={session.data}
      verifyWorkspace={path === "/" || path.startsWith("/workspaces/")}
    >
      {children}
    </AccountBoundary>
  );
}
