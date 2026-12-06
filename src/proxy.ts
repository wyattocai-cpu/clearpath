import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  // The MCP server and its OAuth metadata authenticate with bearer tokens, not the session
  // cookie: they must answer 401 themselves rather than redirect to /login.
  const { pathname } = request.nextUrl;
  if (pathname === "/api/mcp" || pathname.startsWith("/.well-known/")) return NextResponse.next();
  return updateSession(request);
}

export const config = {
  matcher: [
    // Everything except static assets and image optimization.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
