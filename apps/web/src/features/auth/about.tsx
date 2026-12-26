"use client";
import { type FC, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList";
import { HStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { useTranslations } from "next-intl";
import type { GetAdminAboutResponse } from "@/lib/api/generated/types.gen";
import { Administration } from "./administration";
import { Notice } from "./notice";

type AboutProps = Readonly<{
  build: GetAdminAboutResponse;
  frontend: string | null;
}>;

export const About: FC<AboutProps> = ({ build, frontend }) => {
  const t = useTranslations("Admin");
  const auth = useTranslations("Auth");
  const [message, setMessage] = useState("");

  const handleCopy = async (label: string, value: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(value);
      setMessage(t("copied", { label }));
    } catch {
      setMessage(t("copyFailed"));
    }
  };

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
            <HStack align="center" gap={2} wrap="wrap">
              <Text>{value ?? auth("missingIp")}</Text>
              {value ? (
                <Button
                  label={t("copy", { label: t(key) })}
                  onClick={() => void handleCopy(t(key), value)}
                />
              ) : null}
            </HStack>
          </MetadataListItem>
        ))}
      </MetadataList>
      <Notice message={message} />
    </Administration>
  );
};
