import type { Database } from "@/lib/supabase/database.types";
import type { Asset, Channel, Product, Risk, Stage } from "@/lib/domain";

type DB = Database["public"];
export type QueueRow = DB["Views"]["asset_queue"]["Row"];
export type DbStage = DB["Enums"]["workflow_stage"];
export type DbChannel = DB["Enums"]["channel"];
export type DbCategory = DB["Enums"]["product_category"];

/* ---- enum ↔ UI label maps ---- */

export const STAGE_FROM_DB: Record<DbStage, Stage> = {
  submitted: "submitted",
  // Triage merged into Submitted (nothing enters it any more; old rows and history read as Submitted).
  triage: "submitted",
  checklist_review: "checklist",
  revisions: "revisions",
  escalation: "escalation",
  principal_signoff: "principal",
  locked: "locked",
  published: "published",
  expired: "expired",
  withdrawn: "withdrawn",
  superseded: "withdrawn",
};

export const STAGE_TO_DB: Partial<Record<Stage, DbStage>> = Object.fromEntries(
  Object.entries(STAGE_FROM_DB)
    .filter(([db]) => db !== "superseded" && db !== "triage")
    .map(([db, ui]) => [ui, db]),
) as Partial<Record<Stage, DbStage>>;

export const CHANNEL_FROM_DB: Record<DbChannel, Channel> = {
  email: "Email",
  display: "Display",
  social: "Social",
  web: "Web",
  sms: "SMS",
  affiliate_page: "Affiliate page",
  direct_mail: "Direct mail",
  video: "Video",
};
export const CHANNEL_TO_DB = Object.fromEntries(Object.entries(CHANNEL_FROM_DB).map(([k, v]) => [v, k])) as Record<Channel, DbChannel>;

export const PRODUCT_FROM_DB: Record<DbCategory, Product> = {
  credit_card: "Credit card",
  personal_loan: "Personal loan",
  mortgage_prequal: "Mortgage prequal",
};
export const PRODUCT_TO_DB = Object.fromEntries(Object.entries(PRODUCT_FROM_DB).map(([k, v]) => [v, k])) as Record<Product, DbCategory>;

const RISK_FROM_DB: Record<string, Risk> = { high: "High", standard: "Standard", low: "Low" };

/* ---- date formatting ---- */

const DAY = 86_400_000;

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** "Thu 11 Dec" */
export function fmtDue(iso: string | null): string {
  if (!iso) return "—";
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).replace(",", "");
}

/** "Today", "Yesterday" or "12 Nov" */
export function fmtUpdated(ts: string | null, now = new Date()): string {
  if (!ts) return "—";
  const d = isoDate(new Date(ts));
  if (d === isoDate(now)) return "Today";
  if (d === isoDate(new Date(now.getTime() - DAY))) return "Yesterday";
  return new Date(ts).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

/** "1 Jan 2027" */
export function fmtLongDate(iso: string | null): string {
  if (!iso) return "";
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/* ---- rows → UI asset ---- */

/** Stable pseudo-random so thumbnails alternate light/dark per asset. */
function hash(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h);
}

const PATH: Stage[] = ["revisions", "escalation"];

export function assetFromRow(r: QueueRow, affiliateName: Map<string, string>, now = new Date()): Asset {
  const stage = STAGE_FROM_DB[r.stage as DbStage];
  const visited = new Set((r.visited_stages ?? []).map((s) => STAGE_FROM_DB[s as DbStage]));
  const order: Stage[] = ["submitted", "checklist", "revisions", "escalation", "principal", "locked", "published"];
  const cur = order.indexOf(stage === "expired" ? "published" : stage);
  return {
    id: r.code!,
    name: r.title!,
    product: PRODUCT_FROM_DB[r.product_category as DbCategory],
    productName: r.product_name ?? "",
    stuck: !!r.is_stuck,
    channel: CHANNEL_FROM_DB[r.channel as DbChannel],
    stage,
    assigneeId: r.assignee_id,
    ownerId: r.owner_id!,
    risk: RISK_FROM_DB[r.risk_tier ?? "standard"],
    ageHours: r.stage_entered_at ? Math.max(0, Math.round((now.getTime() - new Date(r.stage_entered_at).getTime()) / 3_600_000)) : 0,
    due: fmtDue(r.due_date),
    dueISO: r.due_date,
    version: r.version ?? 1,
    updated: fmtUpdated(r.version_created_at, now),
    updatedAt: r.version_created_at ? isoDate(new Date(r.version_created_at)) : undefined,
    affiliate: r.affiliate_id ? affiliateName.get(r.affiliate_id) ?? null : null,
    headline: r.title!,
    dark: hash(r.code!) % 2 === 0,
    promo: r.promo_start || r.promo_end ? { start: fmtLongDate(r.promo_start), end: fmtLongDate(r.promo_end) } : null,
    promoExpiring: !!r.promo_expiring,
    skipped: PATH.filter((s) => order.indexOf(s) < cur && !visited.has(s)),
    dbId: r.id!,
    reviewId: r.review_id!,
    versionId: r.version_id!,
    submittedBy: r.version_submitted_by,
    approvedBy: r.final_signoff_by,
    brandApprovedBy: r.brand_approved_by,
    nudgedAt: r.nudged_at,
  };
}
