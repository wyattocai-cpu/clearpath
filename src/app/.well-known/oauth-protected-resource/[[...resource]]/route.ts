/**
 * OAuth protected-resource metadata (RFC 9728) for the MCP server: tells MCP clients which
 * authorization server issues tokens for it. Served at /.well-known/oauth-protected-resource
 * and /.well-known/oauth-protected-resource/api/mcp.
 *
 * The authorization server is Supabase Auth's OAuth 2.1 server. VERIFY once it's enabled that
 * its issuer is <project>/auth/v1 and clients can discover it from there.
 */
export function GET(req: Request) {
  const origin = new URL(req.url).origin;
  return Response.json(
    {
      resource: `${origin}/api/mcp`,
      resource_name: "Clearpath",
      authorization_servers: [`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1`],
      bearer_methods_supported: ["header"],
    },
    { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=3600" } },
  );
}

export function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "*" },
  });
}
