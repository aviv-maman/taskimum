"use client";
import type { FC, Ref } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Text";
import { useTranslations } from "next-intl";

type UnavailableProps = Readonly<{
  onRetry?: () => void;
  button?: Ref<HTMLButtonElement>;
}>;

export const Unavailable: FC<UnavailableProps> = ({
  onRetry = () => location.reload(),
  button,
}) => {
  const t = useTranslations("Auth");

  return (
    <Banner
      collapsible={false}
      isDismissable={false}
      role="alert"
      status="error"
      title={<Heading level={1}>{t("unavailable")}</Heading>}
    >
      <Button ref={button ?? null} label={t("retry")} onClick={onRetry} />
    </Banner>
  );
};
