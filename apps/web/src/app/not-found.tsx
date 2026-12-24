"use client";

import { Button } from "@astryxdesign/core/Button";
import { useTranslations } from "next-intl";

export default function NotFound() {
  const t = useTranslations("Errors");
  return (
    <section className="status-panel">
      <h1>{t("missing")}</h1>
      <p>{t("missingDetail")}</p>
      <Button href="/" label={t("back")} />
    </section>
  );
}
