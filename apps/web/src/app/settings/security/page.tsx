import React, { type ReactElement } from "react";
import { getTranslations } from "next-intl/server";
import { Protected } from "@/features/auth/access";
import { Notice } from "@/features/auth/notice";
import { RecentActivity } from "@/features/auth/recent-activity";
import { Security } from "@/features/auth/security";
import { Unavailable } from "@/features/auth/unavailable";
import { currentSession, listSessions, recoveryStatus, securityActivity } from "@/lib/api/client";

export default async function SecurityPage(): Promise<ReactElement> {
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
