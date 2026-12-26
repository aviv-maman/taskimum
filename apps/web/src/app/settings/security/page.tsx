import React from "react";
import { getTranslations } from "next-intl/server";
import { Protected } from "@/features/auth/access";
import { Security } from "@/features/auth/account";
import { Unavailable } from "@/features/auth/browser";
import { Notice } from "@/features/auth/form";
import { RecentActivity } from "@/features/auth/recent-activity";
import { currentSession, listSessions, recoveryStatus, securityActivity } from "@/lib/api/client";

export default async function SecurityPage() {
  const session = await currentSession();
  const t = await getTranslations("Activity");
  const [list, status] = session.ok
    ? await Promise.all([listSessions(), session.data.user.owner ? undefined : recoveryStatus()])
    : [];
  return (
    <Protected path="/settings/security">
      {list?.ok && (!status || status.ok) ? (
        <Security
          activity={
            <React.Suspense fallback={<Notice message={t("loading")} />}>
              <RecentActivity initial={securityActivity()} />
            </React.Suspense>
          }
          sessions={list.data}
          {...(status?.ok ? { status: status.data } : {})}
        />
      ) : (
        <Unavailable />
      )}
    </Protected>
  );
}
