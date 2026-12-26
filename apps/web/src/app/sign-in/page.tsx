import type { ReactElement } from "react";
import { redirect } from "next/navigation";
import { Boundary } from "@/features/auth/boundary";
import { destination } from "@/features/auth/destination";
import { Entry } from "@/features/auth/entry";
import { Unavailable } from "@/features/auth/unavailable";
import { currentSession, registrationAvailable } from "@/lib/api/client";

export default async function SignInPage({
  searchParams,
}: PageProps<"/sign-in">): Promise<ReactElement> {
  const [session, query] = await Promise.all([currentSession(), searchParams]);
  if (session.ok) redirect(session.data.user.onboardingComplete ? "/" : "/onboarding");
  if (session.status !== 401) return <Unavailable />;
  const recovery = query.recovery === "1";
  const available = recovery || query.existing === "1" ? null : await registrationAvailable();

  return (
    <Boundary session={null}>
      <Entry
        isRecovery={recovery}
        isRegistrationAvailable={available?.ok ? available.data.registrationAvailable : null}
        next={destination(query.next)}
      />
    </Boundary>
  );
}
