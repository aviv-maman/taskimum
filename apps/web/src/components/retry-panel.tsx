"use client";

import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Text";
import { useTranslations } from "next-intl";

export function RetryPanel({ retry }: { retry: () => void }) {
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
      <Button label={t("Common.retry")} onClick={retry} />
    </Banner>
  );
}
