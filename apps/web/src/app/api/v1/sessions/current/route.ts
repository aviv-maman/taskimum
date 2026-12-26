import { currentSession } from "@/lib/api/client";

const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request): Promise<Response> {
  const site = request.headers.get("sec-fetch-site");
  if (
    (site !== null && site !== "same-origin") ||
    request.headers.get("x-taskimum-action") !== "reconcile"
  )
    return new Response(null, { headers, status: 403 });
  const result = await currentSession();

  return Response.json(result.ok ? result.data : { wait: result.wait }, {
    headers,
    status: result.ok ? 200 : result.status,
  });
}
