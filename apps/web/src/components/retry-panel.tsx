"use client";

import { Button } from "@astryxdesign/core/Button";
import { useTranslations } from "next-intl";

export function RetryPanel({ retry }: { retry: () => void }) {
  const t = useTranslations();
  return (
    <section className="status-panel" role="alert">
      <h1>{t("Errors.unavailable")}</h1>
      <p>{t("Errors.unavailableDetail")}</p>
      <Button label={t("Common.retry")} onClick={retry} />
    </section>
  );
}
