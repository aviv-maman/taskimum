"use client";
import { type FC, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { TextArea } from "@astryxdesign/core/TextArea";
import { useTranslations } from "next-intl";
import type { IssueRecoveryCodesResponse as SetData } from "@/lib/api/generated/types.gen";
import { Notice } from "./notice";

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
  const [message, setMessage] = useState("");
  const text = set.codes.join("\n");

  const handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setMessage(t("copied"));
    } catch {
      setMessage(t("copyFailed"));
    }
  };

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
      <HStack gap={2} wrap="wrap">
        <Button label={t("copy")} onClick={handleCopy} />
        <Button label={t("download")} onClick={handleDownload} />
      </HStack>
      <Notice message={message} />
      <Button isLoading={isPending} label={t("saved")} onClick={onSave} variant="primary" />
    </VStack>
  );
};
