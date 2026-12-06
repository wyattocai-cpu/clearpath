import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LogoMark } from "@/components/logo-mark";
import { getSessionUser } from "@/lib/auth/session";
import { roleName } from "@/lib/mock-data";
import { createClient } from "@/lib/supabase/server";
import { decide } from "./actions";

export const metadata: Metadata = { title: "Connect an AI app · Clearpath" };

/**
 * Supabase's OAuth server sends the browser here when an AI app asks to connect. Signed-out users
 * are sent to /login first by the proxy and come back here after signing in.
 */
export default function ConsentPage({ searchParams }: PageProps<"/oauth/consent">) {
  return (
    <div className="login-page">
      <div className="card login-card">
        <Suspense>
          <Consent searchParams={searchParams} />
        </Suspense>
      </div>
      <p className="login-foot small muted">Clearpath internal use only · v0.1</p>
    </div>
  );
}

async function Consent({ searchParams }: { searchParams: PageProps<"/oauth/consent">["searchParams"] }) {
  const params = await searchParams;
  const id = typeof params.authorization_id === "string" ? params.authorization_id : "";
  const failed = params.failed === "1";

  const supabase = await createClient();
  const [{ data, error }, user] = await Promise.all([
    id ? supabase.auth.oauth.getAuthorizationDetails(id) : Promise.resolve({ data: null, error: null }),
    getSessionUser(),
  ]);

  const head = (
    <div className="login-logo">
      <span className="logo-mark">
        <LogoMark size={20} />
      </span>
      <span className="logo-word">Clearpath</span>
    </div>
  );

  if (!id || error || !data) {
    return (
      <div className="login-form">
        {head}
        <h1>This connection request isn’t valid</h1>
        <p className="muted">It may have expired. Start connecting again from your AI app.</p>
      </div>
    );
  }
  // Already approved before: Supabase hands back the redirect straight away.
  if ("redirect_url" in data) redirect(data.redirect_url);

  const app = data.client.name || "An AI app";
  const blocked = !user?.active
    ? "Your Clearpath account is deactivated."
    : user.roles.length > 0 && user.roles.every((r) => r === "AFF")
      ? "Affiliate partners can’t connect AI apps to Clearpath yet."
      : null;
  const canAudit = (user?.perms["audit.export"] ?? "off") !== "off";

  return (
    <form className="login-form" action={decide}>
      {head}
      <h1>Connect {app} to Clearpath?</h1>
      {failed && (
        <div className="banner fail" role="alert">
          That didn’t go through. Try again, or start connecting again from your AI app.
        </div>
      )}
      <p>
        <strong>{app}</strong> wants to act as <strong>{user?.name ?? data.user.email}</strong>
        {user?.roles.length ? ` (${user.roles.map(roleName).join(", ")})` : ""}, with <strong>read-only</strong> access.
      </p>
      <div>
        <p className="small strong">It will be able to see what you can see in Clearpath:</p>
        <ul className="small">
          <li>The review queue and asset library</li>
          <li>Assets, their files, checklists, comments and version history</li>
          {canAudit && <li>Audit trails</li>}
          <li>Your notifications</li>
        </ul>
        <p className="small strong">It won’t be able to change anything.</p>
      </div>
      <p className="small muted">
        The connection lasts an hour, then asks you to sign in again. Every request it makes is recorded in Clearpath’s access log, which compliance can review.
      </p>
      {blocked && (
        <div className="banner warn" role="alert">
          {blocked}
        </div>
      )}
      <input type="hidden" name="authorization_id" value={data.authorization_id} />
      <div className="row" style={{ justifyContent: "flex-end", gap: 8 }}>
        <button type="submit" name="decision" value="deny" className="btn">
          Deny
        </button>
        {!blocked && (
          <button type="submit" name="decision" value="allow" className="btn primary">
            Allow
          </button>
        )}
      </div>
    </form>
  );
}
