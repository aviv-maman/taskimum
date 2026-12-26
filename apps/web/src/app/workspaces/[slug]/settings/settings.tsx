import { notFound } from "next/navigation";
import { Unavailable } from "@/features/auth/browser";
import { settings } from "@/features/workspaces/data";
import { WorkspaceSettings } from "@/features/workspaces/settings";

export async function Settings({ slug }: { slug: string }) {
  const result = await settings(slug);
  if (!result.ok) {
    if (result.status === 404) notFound();
    return <Unavailable />;
  }
  return <WorkspaceSettings initial={result.data} />;
}
