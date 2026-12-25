import { Protected } from "@/features/auth/access";
import { Profile } from "@/features/auth/account";
import { Unavailable } from "@/features/auth/browser";
import { destination } from "@/features/auth/destination";
import { currentSession, recoveryStatus } from "@/lib/api/client";

export default async function Onboarding({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const session = await currentSession();
  const status = session.ok && !session.data.user.owner ? await recoveryStatus() : undefined;
  return (
    <Protected path="/onboarding">
      {status && !status.ok ? (
        <Unavailable />
      ) : (
        <Profile
          onboarding
          returnTo={destination((await searchParams).next)}
          {...(status?.ok ? { status: status.data } : {})}
        />
      )}
    </Protected>
  );
}
