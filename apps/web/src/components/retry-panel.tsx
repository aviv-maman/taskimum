"use client";

import { Button } from "@astryxdesign/core/Button";
import { useTranslations } from "next-intl";
import { StatusPanel } from "./status-panel";

export function RetryPanel({ retry }: { retry: () => void }) {
  const t = useTranslations();
  return (
    <StatusPanel
      detail={t("Errors.unavailableDetail")}
      role="alert"
      title={t("Errors.unavailable")}
    >
      <Button label={t("Common.retry")} onClick={retry} />
    </StatusPanel>
  );
}
