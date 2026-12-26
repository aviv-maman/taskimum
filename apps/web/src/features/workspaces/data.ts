import "server-only";
import { z } from "zod";
import { callApi, failure, type Result } from "@/lib/api/client";
import type * as Api from "@/lib/api/generated/types.gen";
import { slugPattern } from "./validation";

const workspace = z.strictObject({
  name: z.string(),
  slug: z.string().regex(slugPattern),
  timeZone: z.string(),
}) satisfies z.ZodType<Api.GetPersonalWorkspaceResponse>;

export function personalWorkspace(): Promise<Result<Api.GetPersonalWorkspaceResponse>> {
  return callApi(
    "/api/v1/workspaces/personal" satisfies Api.GetPersonalWorkspaceData["url"],
    workspace,
  );
}

export async function settings(
  slug: string,
  body?: Api.UpdateWorkspaceData["body"],
): Promise<Result<Api.GetWorkspaceResponse>> {
  if (!slugPattern.test(slug)) return failure(400);
  const path = "/api/v1/workspaces/{slug}" satisfies Api.GetWorkspaceData["url"] &
    Api.UpdateWorkspaceData["url"];

  return callApi(
    path.replace("{slug}", slug),
    workspace.refine((value) => value.slug === slug),
    body ? { body, method: "PATCH" } : undefined,
  );
}
