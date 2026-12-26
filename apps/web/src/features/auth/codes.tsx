"use client";
import type { FC } from "react";
import { Button } from "@astryxdesign/core/Button";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { TextArea } from "@astryxdesign/core/TextArea";
import { useTranslations } from "next-intl";
import { CopyButton } from "@/components/copy-button";
import type { IssueRecoveryCodesResponse as SetData } from "@/lib/api/generated/types.gen";

type CodesProps = Readonly<{
  set: SetData;
  onSave: () => void;
  isPending: boolean;
}>;

function downloadRecoveryCodes(text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = "taskimum-recovery-codes.txt";
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export const Codes: FC<CodesProps> = ({ set, onSave, isPending }) => {
  const t = useTranslations("Auth");
  const text = set.codes.join("\n");

  const handleDownload = (): void => downloadRecoveryCodes(text);

  return (
    <VStack gap={3}>
      <Text as="p">{t("private")}</Text>
      <TextArea
        autoComplete="off"
        hasSpellCheck={false}
        isLabelHidden
        isReadOnly
        label={t("codes")}
        onFocus={({ currentTarget }) => {
          // WebKit places the caret after keyboard focus handlers finish.
          requestAnimationFrame(() => {
            if (document.activeElement === currentTarget) currentTarget.select();
          });
        }}
        rows={10}
        value={text}
      />
      <HStack align="start" gap={2} wrap="wrap">
        <CopyButton
          failureMessage={t("copyFailed")}
          label={t("copy")}
          successMessage={t("copied")}
          value={text}
        />
        <Button label={t("download")} onClick={handleDownload} />
      </HStack>
      <Button isLoading={isPending} label={t("saved")} onClick={onSave} variant="primary" />
    </VStack>
  );
};
