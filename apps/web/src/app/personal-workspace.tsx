import type { FC } from "react";
import { Button } from "@astryxdesign/core/Button";
import { VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { getTranslations } from "next-intl/server";
import { personalWorkspace } from "@/features/workspaces/data";

export const PersonalWorkspace: FC = async () => {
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
};
