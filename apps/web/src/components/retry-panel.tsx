"use client";
import type { FC } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Text";
import { useTranslations } from "next-intl";

type RetryPanelProps = Readonly<{ onRetry: () => void }>;

export const RetryPanel: FC<RetryPanelProps> = ({ onRetry }) => {
  const t = useTranslations();

  return (
    <Banner
      collapsible={false}
      description={t("Errors.unavailableDetail")}
      isDismissable={false}
      role="alert"
      status="error"
      title={<Heading level={1}>{t("Errors.unavailable")}</Heading>}
    >
      <Button label={t("Common.retry")} onClick={onRetry} />
    </Banner>
  );
};
