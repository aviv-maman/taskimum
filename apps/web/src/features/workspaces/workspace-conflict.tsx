import type { FC } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/Stack";
import { useTranslations } from "next-intl";

type WorkspaceConflictProps = Readonly<{
  label: string;
  value: string | undefined;
  onResolve: (choice: "saved" | "draft") => void;
}>;

export const WorkspaceConflict: FC<WorkspaceConflictProps> = ({ label, value, onResolve }) => {
  const t = useTranslations("Workspace");
  if (value === undefined) return null;

  return (
    <Banner
      aria-label={label}
      collapsible={false}
      isDismissable={false}
      role="group"
      status="warning"
      title={t("conflict", { value })}
    >
      <HStack gap={2} wrap="wrap">
        <Button label={t("use")} onClick={() => onResolve("saved")} type="button" />
        <Button label={t("keep")} onClick={() => onResolve("draft")} type="button" />
      </HStack>
    </Banner>
  );
};
