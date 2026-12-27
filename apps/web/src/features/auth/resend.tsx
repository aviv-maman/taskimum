"use client";
import type { FC } from "react";
import { Button } from "@astryxdesign/core/Button";
import { useTranslations } from "next-intl";
import { Notice } from "./notice";

type ResendProps = Readonly<{
  seconds: number;
  isDisabled: boolean;
  onClick: () => void;
}>;

export const Resend: FC<ResendProps> = ({ seconds, isDisabled, onClick }) => {
  const t = useTranslations("Auth");

  return (
    <>
      <Notice message={seconds === 0 ? t("ready") : ""} />
      <Button
        isDisabled={isDisabled || seconds > 0}
        label={seconds ? t("wait", { seconds }) : t("resend")}
        onClick={onClick}
        type="button"
        variant="ghost"
      />
    </>
  );
};
