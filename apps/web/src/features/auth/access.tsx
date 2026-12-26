import "server-only";
import type { FC, ReactNode } from "react";
import { redirect } from "next/navigation";
import { currentSession } from "@/lib/api/client";
import { AccountBoundary } from "./account-boundary";
import { withDestination } from "./destination";
import { Unavailable } from "./unavailable";

type ProtectedProps = Readonly<{
  children: ReactNode;
  path:
    | "/"
    | "/onboarding"
    | "/settings/profile"
    | "/settings/security"
    | "/admin/about"
    | "/admin/registration"
    | `/workspaces/${string}/settings`;
}>;

export const Protected: FC<ProtectedProps> = async ({ children, path }) => {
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
      isWorkspaceVerificationEnabled={path === "/" || path.startsWith("/workspaces/")}
      serverTime={Date.now()}
      session={session.data}
    >
      {children}
    </AccountBoundary>
  );
};
