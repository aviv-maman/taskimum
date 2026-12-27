import type { ReactElement } from "react";
import { Registration } from "@/features/administration/registration";
import { RegistrationDraft } from "@/features/administration/registration-draft";
import { Protected } from "@/features/auth/access";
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
