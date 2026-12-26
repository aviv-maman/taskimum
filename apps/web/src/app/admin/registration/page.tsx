import type { ReactElement } from "react";
import { Protected } from "@/features/auth/access";
import { Registration } from "@/features/auth/registration";
import { RegistrationDraft } from "@/features/auth/registration-draft";
import { Unavailable } from "@/features/auth/unavailable";
import { adminPath, callApi, currentSession, registrationSetting } from "@/lib/api/client";

export default async function RegistrationPage(): Promise<ReactElement> {
  const session = await currentSession();
  const result =
    session.ok && session.data.user.owner && session.data.user.onboardingComplete
      ? await callApi(adminPath, registrationSetting)
      : undefined;
  if (!result?.ok || !session.ok)
    return (
      <Protected path="/admin/registration">
        <Unavailable />
      </Protected>
    );

  // Keep the unsaved selection above the session boundary when reauthentication rotates the cookie.
  return (
    <RegistrationDraft key={session.data.user.id} initial={result.data.registrationMode}>
      <Protected path="/admin/registration">
        <Registration />
      </Protected>
    </RegistrationDraft>
  );
}
