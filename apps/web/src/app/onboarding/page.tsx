import type { ReactElement } from "react";
import { Protected } from "@/features/auth/access";
import { destination } from "@/features/auth/destination";
import { Profile } from "@/features/auth/profile";
import { Unavailable } from "@/features/auth/unavailable";
import { currentSession, recoveryStatus } from "@/lib/api/client";

export default async function OnboardingPage({
  searchParams,
}: PageProps<"/onboarding">): Promise<ReactElement> {
  const session = await currentSession();
  const status = session.ok && !session.data.user.owner ? await recoveryStatus() : undefined;

  return (
    <Protected path="/onboarding">
      {status && !status.ok ? (
        <Unavailable />
      ) : (
        <Profile
          isOnboarding
          returnTo={destination((await searchParams).next)}
          {...(status?.ok ? { status: status.data } : {})}
        />
      )}
    </Protected>
  );
}
