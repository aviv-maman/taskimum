import { z } from "zod";
import { renewSession } from "@/lib/api/client";

const headers = { "Cache-Control": "no-store" };
const input = z.strictObject({ mode: z.enum(["renew", "cookie-only"]) });

export async function POST(request: Request): Promise<Response> {
  if (
    request.headers.get("x-taskimum-action") !== "renew" ||
    request.headers.get("content-type") !== "application/json"
  )
    return new Response(null, { headers, status: 403 });
  const data = input.safeParse(await request.json().catch(() => null));
  if (!data.success) return new Response(null, { headers, status: 400 });
  const result = await renewSession(data.data);

  return Response.json(result.ok ? result.data : { wait: result.wait }, {
    headers,
    status: result.ok ? 200 : result.status,
  });
}
