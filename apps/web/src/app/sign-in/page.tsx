import { redirect } from "next/navigation";
import { Boundary, Unavailable } from "@/features/auth/browser";
import { destination } from "@/features/auth/destination";
import { Entry } from "@/features/auth/entry";
import { currentSession, registrationAvailable } from "@/lib/api/client";

export default async function SignIn({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [session, query] = await Promise.all([currentSession(), searchParams]);
  if (session.ok) redirect(session.data.user.onboardingComplete ? "/" : "/onboarding");
  if (session.status !== 401) return <Unavailable />;
  const recovery = query.recovery === "1";
  const available = recovery || query.existing === "1" ? null : await registrationAvailable();
  return (
    <Boundary session={null}>
      <Entry
        next={destination(query.next)}
        recovery={recovery}
        registration={available?.ok ? available.data.registrationAvailable : null}
      />
    </Boundary>
  );
}
