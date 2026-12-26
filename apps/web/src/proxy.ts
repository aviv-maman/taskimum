import { type NextRequest, NextResponse } from "next/server";
import { sessionCredential } from "./lib/api/session-cookie";
import { cleanupPath } from "./lib/api/session-paths";
import { getWebEnv } from "./lib/config/env";

// Match pages too. Server Actions are posted to the page that hosts them.
export function proxy(request: NextRequest): NextResponse<unknown> {
  const cookie = request.headers.get("cookie");
  if (sessionCredential(cookie, getWebEnv().APP_URL) === null) {
    if (request.method === "POST" && request.nextUrl.pathname === cleanupPath)
      return NextResponse.next();

    return new NextResponse(null, { headers: { "Cache-Control": "no-store" }, status: 400 });
  }

  return NextResponse.next();
}
