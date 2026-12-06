import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { type AuthFailure, authenticate } from "@/lib/mcp/auth";
import { buildServer } from "@/lib/mcp/server";

/**
 * Clearpath's MCP server (Streamable HTTP, stateless). Each request carries the user's bearer
 * token; a server is built for that user with only the read-only tools their roles allow.
 */
async function handle(req: Request): Promise<Response> {
  const auth = await authenticate(req);
  if (!auth.ok) return unauthorized(req, auth);

  const { ctx } = auth;
  const server = buildServer(ctx);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req, {
      authInfo: { token: ctx.token, clientId: ctx.clientId ?? "web-session (development)", scopes: [], expiresAt: ctx.expiresAt },
    });
  } finally {
    await server.close();
  }
}

/** 401/403 with the pointer MCP clients follow to find where to sign in (RFC 9728). */
function unauthorized(req: Request, f: AuthFailure): Response {
  const metadata = new URL("/.well-known/oauth-protected-resource/api/mcp", req.url).href;
  const quote = (s: string) => s.replace(/["\\]/g, "");
  const params = [`resource_metadata="${metadata}"`];
  if (f.error) params.push(`error="${f.error}"`, `error_description="${quote(f.description)}"`);
  return Response.json(
    { error: f.error ?? "unauthorized", error_description: f.description },
    { status: f.status, headers: { "WWW-Authenticate": `Bearer ${params.join(", ")}` } },
  );
}

export { handle as GET, handle as POST, handle as DELETE };
