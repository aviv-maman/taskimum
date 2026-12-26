import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Heading } from "@astryxdesign/core/Heading";
import { VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { getTranslations } from "next-intl/server";
import { Protected } from "@/features/auth/access";
import { AccountLinks } from "@/features/auth/account";
import { personalWorkspace } from "@/features/workspaces/data";
import { ProjectsIcon } from "./projects-icon";

async function PersonalWorkspace() {
  const t = await getTranslations("Workspace");
  const result = await personalWorkspace();
  if (!result.ok) return <Text as="p">{t("unavailable")}</Text>;
  return (
    <VStack gap={2}>
      <Text as="p" textWrap="wrap">
        {result.data.name}
      </Text>
      <Button
        href={`/workspaces/${result.data.slug}/settings`}
        label={t("title")}
        width="fit-content"
      />
    </VStack>
  );
}

export default async function ProjectsPage() {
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
