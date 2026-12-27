"use client";
import type { FC, ReactNode } from "react";
import { HStack } from "@astryxdesign/core/Stack";
import { Heading } from "@astryxdesign/core/Text";
import { useTranslations } from "next-intl";
import { GuardedLink } from "@/components/guarded-link";
import { Panel } from "@/features/auth/panel";

type AdministrationProps = Readonly<{
  page: "about" | "registration";
  children: ReactNode;
}>;

export const Administration: FC<AdministrationProps> = ({ page, children }) => {
  const t = useTranslations("Admin");
  const auth = useTranslations("Auth");

  return (
    <Panel title={auth("administration")}>
      <HStack aria-label={auth("administration")} as="nav" gap={4} wrap="wrap">
        {(["about", "registration"] as const).map((item) => (
          <GuardedLink
            key={item}
            aria-current={page === item ? "page" : undefined}
            href={`/admin/${item}`}
            prefetch={false}
          >
            {t(item)}
          </GuardedLink>
        ))}
      </HStack>
      <Heading level={2}>{t(page)}</Heading>
      {children}
    </Panel>
  );
};
