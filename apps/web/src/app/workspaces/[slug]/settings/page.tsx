import type { ReactElement } from "react";
import { notFound } from "next/navigation";
import { Protected } from "@/features/auth/access";
import { slugPattern } from "@/features/workspaces/validation";
import { Settings } from "./settings";

export default async function WorkspacePage({
  params,
}: PageProps<"/workspaces/[slug]/settings">): Promise<ReactElement> {
  const { slug } = await params;
  if (!slugPattern.test(slug)) notFound();

  return (
    <Protected path={`/workspaces/${slug}/settings`}>
      <Settings slug={slug} />
    </Protected>
  );
}
