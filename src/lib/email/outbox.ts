import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isNotificationKind } from "@/lib/notifications";
import { emailConfigured, sendEmail } from "./send";
import { renderNotificationEmail } from "./templates";

/** Resend's free tier allows about 2 requests a second. */
const SEND_SPACING_MS = 600;

/**
 * Addresses that are never emailed: the demo accounts use a reserved domain that can't receive
 * mail. Override with EMAIL_SKIP_DOMAINS (comma-separated) if needed.
 */
const SKIP_DOMAINS = (process.env.EMAIL_SKIP_DOMAINS ?? "clearpath.example")
  .split(",")
  .map((d) => d.trim().toLowerCase())
  .filter(Boolean);

function undeliverable(address: string): boolean {
  const domain = address.split("@").pop()?.toLowerCase() ?? "";
  return SKIP_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`));
}

/**
 * Email every notification that's waiting in the outbox (the notifications table).
 *
 * Rows are claimed atomically by claim_notification_emails(), so concurrent drains never send
 * twice; each row ends as sent, skipped (inactive recipient, muted, no address, no provider)
 * or failed (retried up to 3 times by later drains).
 */
export async function drainEmailOutbox(max = 25): Promise<{ claimed: number; sent: number; skipped: number; failed: number }> {
  const tally = { claimed: 0, sent: 0, skipped: 0, failed: 0 };
  const admin = createAdminClient();
  if (!admin) return tally;

  const { data: rows, error } = await admin.rpc("claim_notification_emails", { max_rows: max });
  if (error) {
    console.error("[email] couldn't claim the outbox:", error.message);
    return tally;
  }
  if (!rows?.length) return tally;
  tally.claimed = rows.length;

  const userIds = [...new Set(rows.map((r) => r.user_id))];
  const assetIds = [...new Set(rows.map((r) => r.asset_id).filter((x): x is string => !!x))];
  const [{ data: people }, { data: prefs }, { data: assets }] = await Promise.all([
    admin.from("profiles").select("id, full_name, email, active").in("id", userIds),
    admin.from("user_preferences").select("user_id, email_muted").in("user_id", userIds),
    assetIds.length ? admin.from("assets").select("id, code, title").in("id", assetIds) : Promise.resolve({ data: [] as { id: string; code: string; title: string }[] }),
  ]);
  const person = new Map((people ?? []).map((p) => [p.id, p]));
  const muted = new Map((prefs ?? []).map((p) => [p.user_id, new Set<string>(p.email_muted ?? [])]));
  const asset = new Map((assets ?? []).map((a) => [a.id, a]));

  const finish = (id: string, status: "sent" | "skipped" | "failed", note: string | null) =>
    admin
      .from("notifications")
      .update({ email_status: status, email_error: note, emailed_at: status === "sent" ? new Date().toISOString() : null })
      .eq("id", id);

  let sentOne = false;
  for (const n of rows) {
    const p = person.get(n.user_id);
    const skip = !p?.active ? "Recipient is inactive" : !p.email ? "Recipient has no email address" : undeliverable(p.email) ? "Demo address (not emailed)" : muted.get(n.user_id)?.has(n.kind) ? "Muted by recipient" : !isNotificationKind(n.kind) ? `No email for ${n.kind}` : null;
    if (skip) {
      await finish(n.id, "skipped", skip);
      tally.skipped++;
      continue;
    }
    const a = n.asset_id ? asset.get(n.asset_id) : undefined;
    const email = renderNotificationEmail({
      kind: n.kind as Parameters<typeof renderNotificationEmail>[0]["kind"],
      body: n.body,
      recipientName: p!.full_name,
      asset: a ? { code: a.code, title: a.title } : null,
    });
    if (sentOne && emailConfigured()) await new Promise((r) => setTimeout(r, SEND_SPACING_MS));
    const res = await sendEmail({ to: p!.email!, ...email });
    sentOne = true;
    if (res.ok === true) {
      await finish(n.id, "sent", null);
      tally.sent++;
    } else if (res.ok === "logged") {
      await finish(n.id, "skipped", "No email provider configured (RESEND_API_KEY); logged to the server console");
      tally.skipped++;
    } else {
      // Permanent failures stop here; retryable ones stay claimable (up to 3 attempts).
      await admin
        .from("notifications")
        .update({ email_status: "failed", email_error: res.error, ...(res.retry ? {} : { email_attempts: 99 }) })
        .eq("id", n.id);
      tally.failed++;
    }
  }
  return tally;
}

/**
 * After the current request responds, email whatever it put in the outbox. Best-effort by design:
 * anything it misses stays pending and goes out with the next drain (any later action, or the
 * cron sweep).
 */
export function deliverEmailsSoon() {
  after(async () => {
    try {
      await drainEmailOutbox();
    } catch (e) {
      console.error("[email] drain failed:", e);
    }
  });
}
