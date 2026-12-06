import { NOTIFICATION_KINDS, type NotificationKind } from "@/lib/notifications";

/** The app's public address, for links in emails. */
export function siteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) return explicit.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return "http://localhost:3000";
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// Brand colours (from the design tokens), inlined because email clients ignore stylesheets.
const C = { chrome: "#253244", accent: "#34557a", ink: "#1e252d", muted: "#556170", line: "#d9dfe7", paper: "#f3f5f8", white: "#ffffff" };
const FONT = "'IBM Plex Sans', -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

/** One notification email: subject, branded HTML and a plain-text part. */
export function renderNotificationEmail(input: {
  kind: NotificationKind;
  body: string;
  recipientName: string;
  asset: { code: string; title: string } | null;
}): { subject: string; html: string; text: string } {
  const k = NOTIFICATION_KINDS[input.kind];
  const base = siteUrl();
  const link = input.asset ? `${base}/assets/${input.asset.code}` : base;
  const settings = `${base}/profile#email`;
  const first = input.recipientName.split(/\s+/)[0] || input.recipientName;
  const subject = input.body;

  const html = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:${C.paper};">
<span style="display:none;max-height:0;overflow:hidden;">${esc(k.next)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.paper};padding:32px 12px;">
<tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;font-family:${FONT};">
    <tr><td style="padding:0 4px 14px;">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        <td style="width:26px;height:26px;background:${C.chrome};border-radius:6px;color:${C.white};font-weight:700;font-size:14px;text-align:center;line-height:26px;">C</td>
        <td style="padding-left:9px;font-size:15px;font-weight:600;color:${C.ink};">Clearpath</td>
      </tr></table>
    </td></tr>
    <tr><td style="background:${C.white};border:1px solid ${C.line};border-radius:8px;padding:28px 28px 24px;">
      <p style="margin:0 0 6px;font-size:13px;color:${C.muted};">Hi ${esc(first)},</p>
      <h1 style="margin:0 0 14px;font-size:20px;line-height:1.3;font-weight:600;color:${C.ink};">${esc(k.heading)}</h1>
      ${
        input.asset
          ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;border:1px solid ${C.line};border-radius:6px;">
        <tr><td style="padding:12px 14px;">
          <div style="font-size:15px;font-weight:600;color:${C.ink};">${esc(input.asset.title)}</div>
          <div style="font-family:'IBM Plex Mono',Menlo,monospace;font-size:12px;color:${C.muted};margin-top:2px;">${esc(input.asset.code)}</div>
        </td></tr></table>`
          : ""
      }
      <p style="margin:0 0 6px;font-size:14px;line-height:1.5;color:${C.ink};">${esc(input.body)}.</p>
      <p style="margin:0 0 22px;font-size:14px;line-height:1.5;color:${C.muted};">${esc(k.next)}</p>
      <a href="${esc(link)}" style="display:inline-block;background:${C.accent};color:${C.white};text-decoration:none;font-size:14px;font-weight:600;padding:10px 18px;border-radius:6px;">${esc(k.cta)}</a>
    </td></tr>
    <tr><td style="padding:16px 4px 0;font-size:12px;line-height:1.5;color:${C.muted};">
      Sent because “Email me when ${esc(k.setting)}” is on.
      <a href="${esc(settings)}" style="color:${C.accent};">Change your email settings</a>.
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;

  const text = [
    `Hi ${first},`,
    "",
    k.heading,
    input.asset ? `${input.asset.title} (${input.asset.code})` : null,
    "",
    `${input.body}.`,
    k.next,
    "",
    `${k.cta}: ${link}`,
    "",
    `Sent because "Email me when ${k.setting}" is on. Change your email settings: ${settings}`,
  ]
    .filter((l) => l !== null)
    .join("\n");

  return { subject, html, text };
}
