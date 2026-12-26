"use client";
import type { FC } from "react";
import { HStack } from "@astryxdesign/core/Stack";
import { useTranslations } from "next-intl";
import { GuardedLink } from "@/components/guarded-link";
import { useSession } from "./browser-session";
import { Exit } from "./exit";

export const AccountLinks: FC = () => {
  const t = useTranslations("Auth");
  const { user } = useSession();

  return (
    <HStack align="center" gap={4} wrap="wrap">
      <GuardedLink href="/settings/profile" prefetch={false}>
        {t("profile")}
      </GuardedLink>
      <GuardedLink href="/settings/security" prefetch={false}>
        {t("sessionsLink")}
      </GuardedLink>
      {user.owner ? (
        <GuardedLink href="/admin" prefetch={false}>
          {t("administration")}
        </GuardedLink>
      ) : null}
      <Exit />
    </HStack>
  );
};
