import type { ReactElement } from "react";
import { About } from "@/features/administration/about";
import { Protected } from "@/features/auth/access";
import { Unavailable } from "@/features/auth/unavailable";
import { adminAbout, currentSession } from "@/lib/api/client";
import { getWebEnv } from "@/lib/config/env";

export default async function AboutPage(): Promise<ReactElement> {
  const session = await currentSession();
  const result =
    session.ok && session.data.user.owner && session.data.user.onboardingComplete
      ? await adminAbout()
      : undefined;

  return (
    <Protected path="/admin/about">
      {result?.ok ? (
        <About build={result.data} frontend={getWebEnv().GIT_COMMIT_SHA?.slice(0, 12) ?? null} />
      ) : (
        <Unavailable />
      )}
    </Protected>
  );
}
