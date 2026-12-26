import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { getTranslations } from "next-intl/server";
import { Protected } from "@/features/auth/access";
import { AccountLinks } from "@/features/auth/account";
import { personalWorkspace } from "@/features/workspaces/data";
import { ProjectIllustration } from "./project-illustration";
import "./projects.css";

async function PersonalWorkspace() {
  const t = await getTranslations("Workspace");
  const result = await personalWorkspace();
  if (!result.ok) return <Text as="p">{t("unavailable")}</Text>;
  return (
    <VStack align="start" gap={2}>
      <Text as="p" textWrap="wrap">
        {result.data.name}
      </Text>
      <Button href={`/workspaces/${result.data.slug}/settings`} label={t("title")} />
    </VStack>
  );
}

export default async function ProjectsPage() {
  const t = await getTranslations("Projects");
  return (
    <Protected path="/">
      <VStack aria-labelledby="projects-title" as="section" className="projects" gap={6}>
        <Heading id="projects-title" level={1}>
          {t("title")}
        </Heading>
        <PersonalWorkspace />
        <AccountLinks />
        <VStack align="center" className="projects-empty" gap={2} justify="center">
          <ProjectIllustration />
          <Heading level={2}>{t("empty")}</Heading>
          <Text as="p">{t("emptyDetail")}</Text>
        </VStack>
      </VStack>
    </Protected>
  );
}
