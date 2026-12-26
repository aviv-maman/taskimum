import type { ReactElement } from "react";
import type { Route } from "next";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { getTranslations } from "next-intl/server";

const projectsRoute = "/" satisfies Route;

export default async function NotFound(): Promise<ReactElement> {
  const t = await getTranslations("Errors");

  return (
    <EmptyState
      actions={<Button href={projectsRoute} label={t("back")} />}
      description={t("missingDetail")}
      headingLevel={1}
      title={t("missing")}
    />
  );
}
