import { Protected } from "@/features/auth/access";
import { Security } from "@/features/auth/account";
import { Unavailable } from "@/features/auth/browser";
import { currentSession, listSessions, recoveryStatus } from "@/lib/api/client";

export default async function SecurityPage() {
  const session = await currentSession();
  const [list, status] = session.ok
    ? await Promise.all([listSessions(), session.data.user.owner ? undefined : recoveryStatus()])
    : [];
  return (
    <Protected path="/settings/security">
      {list?.ok && (!status || status.ok) ? (
        <Security sessions={list.data} {...(status?.ok ? { status: status.data } : {})} />
      ) : (
        <Unavailable />
      )}
    </Protected>
  );
}
