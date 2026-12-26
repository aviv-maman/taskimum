"use client";
import type { FC } from "react";
import { Button } from "@astryxdesign/core/Button";
import { useTranslations } from "next-intl";
import type { useFormState } from "./form-state";
import { Notice } from "./notice";

type ResendProps = Readonly<{
  state: ReturnType<typeof useFormState>;
  onClick: () => void;
}>;

export const Resend: FC<ResendProps> = ({ state, onClick }) => {
  const t = useTranslations("Auth");

  return (
    <>
      <Notice message={state.seconds === 0 ? t("ready") : ""} />
      <Button
        isDisabled={state.pending || state.seconds > 0}
        label={state.seconds ? t("wait", { seconds: state.seconds }) : t("resend")}
        onClick={onClick}
        type="button"
        variant="ghost"
      />
    </>
  );
};
