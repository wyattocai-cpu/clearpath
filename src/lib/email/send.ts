/**
 * Sends one email through Resend (https://resend.com), using its HTTP API directly.
 *
 * Configuration (server env):
 *   RESEND_API_KEY  required to send; without it emails are logged to the server console instead
 *   EMAIL_FROM      sender, e.g. "Clearpath <notifications@your-domain>". Defaults to Resend's
 *                   test sender, which can only deliver to the Resend account owner's address.
 */
export type SendResult = { ok: true; id: string | null } | { ok: false; error: string; retry: boolean } | { ok: "logged" };

export function emailConfigured(): boolean {
  return !!process.env.RESEND_API_KEY;
}

export async function sendEmail(msg: { to: string; subject: string; html: string; text: string }): Promise<SendResult> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.info(`[email] (not sent: RESEND_API_KEY isn't set) to=${msg.to} subject=${JSON.stringify(msg.subject)}`);
    return { ok: "logged" };
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || "Clearpath <onboarding@resend.dev>",
        to: [msg.to],
        subject: msg.subject,
        html: msg.html,
        text: msg.text,
      }),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
    if (res.ok) return { ok: true, id: body.id ?? null };
    // Rate limits and server errors are worth retrying; a bad address or sender isn't.
    return { ok: false, error: `${res.status} ${body.name ?? ""} ${body.message ?? ""}`.trim(), retry: res.status === 429 || res.status >= 500 };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), retry: true };
  }
}
