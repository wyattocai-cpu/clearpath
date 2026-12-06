import { createClient } from "@supabase/supabase-js";
import { type SessionUser, loadUser } from "@/lib/auth/session";
import type { Database } from "@/lib/supabase/database.types";
import type { Db } from "@/lib/supabase/types";

/** Everything a tool call needs: a database client acting as the user, and who they are. */
export type McpContext = {
  db: Db;
  user: SessionUser;
  /** The OAuth client the token was issued to (e.g. Claude). Null only for pasted web tokens in development. */
  clientId: string | null;
  token: string;
  expiresAt?: number;
};

export type AuthFailure = {
  status: 401 | 403;
  /** RFC 6750 error code for WWW-Authenticate; absent when no token was sent. */
  error?: "invalid_token" | "insufficient_scope";
  description: string;
};

/** A connection lasts this long after sign-in, then the client sends the user through the browser sign-in again (docs/mcp-design.md, "Decided"). */
export const SESSION_MAX_SECONDS = 60 * 60;

/**
 * Testing only: accept a web session's access token (pasted from the browser) instead of an OAuth
 * token, to try the tools before the OAuth server is enabled. Opt-in with MCP_ALLOW_WEB_TOKENS=1,
 * and only locally or on a Vercel preview, never in production. Such sessions aren't read-only in
 * the database (no client_id claim); the tools themselves still only read.
 */
const allowWebTokens =
  process.env.MCP_ALLOW_WEB_TOKENS === "1" && (process.env.NODE_ENV !== "production" || process.env.VERCEL_ENV === "preview");

/** Check the bearer token and load the user it belongs to. Every query then runs as that user, under RLS. */
export async function authenticate(req: Request): Promise<{ ok: true; ctx: McpContext } | ({ ok: false } & AuthFailure)> {
  const token = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) return { ok: false, status: 401, description: "Sign in to Clearpath to connect." };

  // Never the service-role key: the database's permission checks only run for a signed-in user.
  const db = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  const { data, error } = await db.auth.getClaims(token);
  const claims = data?.claims;
  if (error || !claims?.sub) return { ok: false, status: 401, error: "invalid_token", description: "Your Clearpath sign-in has expired or isn't valid. Sign in again." };

  // Only tokens issued to an OAuth client (the AI app the user approved) are accepted.
  const clientId = typeof claims.client_id === "string" && claims.client_id ? claims.client_id : null;
  if (!clientId && !allowWebTokens) {
    return { ok: false, status: 401, error: "invalid_token", description: "This token wasn't issued for Clearpath's AI connection. Connect through your AI app to sign in." };
  }

  // 1-hour cap from sign-in, however often the token is refreshed. VERIFY: that amr timestamps
  // on OAuth-issued tokens record when the user signed in / approved the connection.
  const signedInAt = earliestAuthTime(claims.amr) ?? claims.iat;
  if (Date.now() / 1000 - signedInAt > SESSION_MAX_SECONDS) {
    return { ok: false, status: 401, error: "invalid_token", description: "Clearpath's AI connection lasts an hour. Sign in again to continue." };
  }

  const user = await loadUser(db, claims.sub);
  if (!user?.active) return { ok: false, status: 403, error: "insufficient_scope", description: "Your Clearpath account is deactivated." };
  // Open question in docs/mcp-design.md: affiliates are left out until that's decided.
  if (user.roles.length > 0 && user.roles.every((r) => r === "AFF")) {
    return { ok: false, status: 403, error: "insufficient_scope", description: "Affiliate partners can't use Clearpath's AI connection yet." };
  }

  return { ok: true, ctx: { db, user, clientId, token, expiresAt: claims.exp } };
}

function earliestAuthTime(amr: unknown): number | undefined {
  if (!Array.isArray(amr)) return undefined;
  const times = amr.map((e) => (typeof e === "object" && e && typeof e.timestamp === "number" ? e.timestamp : NaN)).filter(Number.isFinite);
  return times.length ? Math.min(...times) : undefined;
}
