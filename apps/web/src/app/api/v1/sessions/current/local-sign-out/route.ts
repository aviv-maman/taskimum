import { NextResponse } from "next/server";
import { z } from "zod";
import { sessionCredential, sessionScope } from "@/lib/api/session-cookie";
import { getWebEnv } from "@/lib/config/env";

const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request): Promise<NextResponse<unknown>> {
  const origin = getWebEnv().APP_URL;
  const site = request.headers.get("sec-fetch-site");
  if (
    request.headers.get("origin") !== origin ||
    (site !== null && site !== "same-origin") ||
    request.headers.get("x-taskimum-action") !== "sign-out"
  )
    return new NextResponse(null, { headers, status: 403 });
  if (
    request.headers.get("content-type") !== "application/json" ||
    sessionCredential(request.headers.get("cookie"), origin) !== null
  )
    return new NextResponse(null, { headers, status: 400 });
  const body: unknown = await request.json().catch(() => null);
  if (!z.strictObject({ confirmed: z.literal(true) }).safeParse(body).success)
    return new NextResponse(null, { headers, status: 400 });
  const response = NextResponse.json({ revocation: "unconfirmed" }, { headers });
  response.cookies.set({ ...sessionScope(origin), maxAge: 0, value: "" });

  return response;
}
