import { notFound } from "next/navigation";
import { Protected } from "@/features/auth/access";
import { Unavailable } from "@/features/auth/browser";
import { settings } from "@/features/workspaces/data";
import { WorkspaceSettings } from "@/features/workspaces/settings";
import { slugPattern } from "@/features/workspaces/validation";

async function Settings({ slug }: { slug: string }) {
  const result = await settings(slug);
  if (!result.ok) {
    if (result.status === 404) notFound();
    return <Unavailable />;
  }
  return <WorkspaceSettings initial={result.data} />;
}

export default async function WorkspacePage({ params }: PageProps<"/workspaces/[slug]/settings">) {
  const { slug } = await params;
  if (!slugPattern.test(slug)) notFound();
  return (
    <Protected path={`/workspaces/${slug}/settings`}>
      <Settings slug={slug} />
    </Protected>
  );
}
