import type { Route } from "next";
import { Button } from "@astryxdesign/core/Button";
import { getTranslations } from "next-intl/server";
import { StatusPanel } from "@/components/status-panel";

const projectsRoute = "/" satisfies Route;

export default async function NotFound() {
  const t = await getTranslations("Errors");
  return (
    <StatusPanel detail={t("missingDetail")} title={t("missing")}>
      <Button href={projectsRoute} label={t("back")} />
    </StatusPanel>
  );
}
