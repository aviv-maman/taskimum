"use client";
import type { FC } from "react";
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { useTranslations } from "next-intl";
import { CopyButton } from "@/components/copy-button";
import type { GetAdminAboutResponse } from "@/lib/api/generated/types.gen";
import { Administration } from "./administration";

type AboutProps = Readonly<{
  build: GetAdminAboutResponse;
  frontend: string | null;
}>;

export const About: FC<AboutProps> = ({ build, frontend }) => {
  const t = useTranslations("Admin");
  const auth = useTranslations("Auth");

  return (
    <Administration page="about">
      <MetadataList columns={1} label={{ position: "top" }}>
        {(
          [
            ["version", build.version],
            ["frontend", frontend],
            ["backend", build.commit],
          ] as const
        ).map(([key, value]) => (
          <MetadataListItem key={key} label={t(key)}>
            <HStack align="start" gap={2}>
              <VStack paddingBlockStart={1.5}>
                <Text>{value ?? auth("missingIp")}</Text>
              </VStack>
              {value ? (
                <CopyButton
                  failureMessage={t("copyFailed")}
                  label={t("copy", { label: t(key) })}
                  successMessage={t("copied", { label: t(key) })}
                  value={value}
                  variant="icon"
                />
              ) : null}
            </HStack>
          </MetadataListItem>
        ))}
      </MetadataList>
    </Administration>
  );
};
