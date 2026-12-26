import type { FC } from "react";
import { notFound } from "next/navigation";
import { Unavailable } from "@/features/auth/unavailable";
import { settings } from "@/features/workspaces/data";
import { WorkspaceSettings } from "@/features/workspaces/settings";

type SettingsProps = Readonly<{ slug: string }>;

export const Settings: FC<SettingsProps> = async ({ slug }) => {
  const result = await settings(slug);
  if (!result.ok) {
    if (result.status === 404) notFound();

    return <Unavailable />;
  }

  return <WorkspaceSettings initial={result.data} />;
};
