import type { ReactElement } from "react";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Heading } from "@astryxdesign/core/Heading";
import { VStack } from "@astryxdesign/core/Stack";
import { getTranslations } from "next-intl/server";
import { Protected } from "@/features/auth/access";
import { AccountLinks } from "@/features/auth/account-links";
import { PersonalWorkspace } from "./personal-workspace";
import { ProjectsIcon } from "./projects-icon";

export default async function ProjectsPage(): Promise<ReactElement> {
  const t = await getTranslations("Projects");

  return (
    <Protected path="/">
      <VStack aria-labelledby="projects-title" as="section" gap={6} padding={4}>
        <Heading id="projects-title" level={1}>
          {t("title")}
        </Heading>
        <PersonalWorkspace />
        <AccountLinks />
        <EmptyState
          description={t("emptyDetail")}
          headingLevel={2}
          icon={<ProjectsIcon />}
          title={t("empty")}
        />
      </VStack>
    </Protected>
  );
}
