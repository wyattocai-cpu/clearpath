import { createClient } from "@/lib/supabase/server";
import type { Asset, CheckResult, PillTone, Stage } from "@/lib/domain";
import { stageLabel, stageTone } from "@/lib/domain";
import { listAssets } from "./queries";
import { type DbCategory, type DbChannel, type DbStage, PRODUCT_TO_DB, CHANNEL_TO_DB, STAGE_FROM_DB, fmtUpdated } from "./map";

export type ChecklistItem = {
  id: string;
  code: string;
  title: string;
  guidance: string;
  result: CheckResult;
  note: string | null;
  completedBy: string | null;
  /** Version this result was carried over from on resubmission, until a reviewer sets it. */
  carriedFrom: number | null;
  /** AI pre-check verdict for this item, its finding, the submitter's override reason, and the known pitfall it matched. */
  ai: { verdict: "ok" | "flagged" | "unsure"; finding: string | null; override: string | null; pitfall: string | null } | null;
  /** Open pitfalls for this checklist item (pending ones only for people who can propose or approve). */
  pitfalls: ItemPitfall[];
};
export type ItemPitfall = { id: string; title: string; guidance: string; status: "pending" | "active"; seen: number; proposedBy: string; onThisItem: boolean };
export type ChecklistGroup = { regulation: string; name: string; items: ChecklistItem[] };

export type Anchor = { x: number; y: number; w?: number; h?: number };

export type CommentItem = {
  id: string;
  authorId: string;
  when: string;
  body: string;
  code: string | null;
  checklistItemId: string | null;
  /** Where on the asset the comment points, as fractions of its width / height. w and h are set for a highlighted area, absent for a point pin. */
  anchor: Anchor | null;
  pin: number | null;
  resolved: boolean;
  version: number;
  replies: { id: string; authorId: string; when: string; body: string }[];
};

export type VersionItem = {
  id: string;
  version: number;
  date: string;
  byId: string;
  summary: string;
  outcome: string;
  tone: PillTone;
  fileName: string;
  mimeType: string;
  /** Short-lived link to the uploaded file, when it exists in storage. */
  fileUrl: string | null;
  restoredFrom: number | null;
};

export type DisclosureItem = { kind: string; text: string; placement: string; present: boolean };

export type AuditItem = { id: number; at: string; actorId: string | null; action: string; target: string | null; version: number | null };

export type AssetDetail = {
  asset: Asset;
  review: {
    id: string;
    escalationReason: string | null;
    finalSignoffBy: string | null;
    finalSignoffAt: string | null;
    brandApprovedBy: string | null;
    submittedBy: string | null;
    /** What the reviewer asked the submitter to change, and who asked. */
    revisionNote: string | null;
    revisionBy: string | null;
    /** The AI pre-check of this version, when one was attempted. */
    precheck: { status: "done" | "skipped" | "error"; reason: string | null; model: string | null } | null;
  };
  checklist: ChecklistGroup[];
  comments: CommentItem[];
  versions: VersionItem[];
  /** Required disclosures as provided in the current version. */
  disclosures: DisclosureItem[];
  /** The same, for every version (keyed by version number). */
  disclosuresByVersion: Record<number, DisclosureItem[]>;
  /** Every stage any review of this asset has been through (to hide Revisions / Escalation when never used). */
  everVisited: Stage[];
  /** null when the user may not read the audit trail. */
  audit: AuditItem[] | null;
};

const isFrac = (n: unknown): n is number => typeof n === "number" && n >= 0 && n <= 1;

/** A stored anchor, if it's well formed: a point, or a point plus a size. */
function parseAnchor(raw: unknown): Anchor | null {
  const a = raw as Partial<Anchor> | null;
  if (!a || !isFrac(a.x) || !isFrac(a.y)) return null;
  return isFrac(a.w) && isFrac(a.h) && a.w > 0 && a.h > 0 ? { x: a.x, y: a.y, w: a.w, h: a.h } : { x: a.x, y: a.y };
}

function fmtWhen(ts: string, now = new Date()): string {
  const day = fmtUpdated(ts, now);
  const time = new Date(ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  return `${day} ${time}`;
}

function fmtStamp(ts: string): string {
  const d = new Date(ts);
  return `${d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" })} ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })}`;
}

const PLACEMENT_LABEL: Record<string, string> = {
  below_headline: "Below headline",
  near_cta: "Near CTA",
  footer: "Footer",
  top_of_page: "Top of page",
};

/** Everything the Review Workspace shows for one asset, or null if it doesn't exist / isn't visible. */
export async function getAssetDetail(code: string, canReadAudit: boolean): Promise<AssetDetail | null> {
  const asset = (await listAssets()).find((a) => a.id === code);
  if (!asset?.dbId || !asset.reviewId) return null;
  const supabase = await createClient();
  const now = new Date();

  const [review, items, comments, versions, kinds, allReviews, audit] = await Promise.all([
    supabase
      .from("reviews")
      .select("id, escalation_reason, final_signoff_by, final_signoff_at, brand_approved_by, revision_note, revision_requested_by, asset_versions(submitted_by, ai_prechecks(status, status_reason, model, results))")
      .eq("id", asset.reviewId)
      .single(),
    supabase
      .from("review_checklist_items")
      .select("id, template_item_id, code, regulation, title, guidance, result, note, completed_by, carried_from, sort_order, ai_verdict, ai_finding, ai_override, checklist_template_items(checklist_templates(name))")
      .eq("review_id", asset.reviewId)
      .order("sort_order"),
    supabase
      .from("comments")
      .select("id, author_id, body, created_at, parent_id, anchor, resolved_at, checklist_item_id, review_checklist_items(code), asset_versions(version)")
      .eq("asset_id", asset.dbId)
      .order("created_at"),
    supabase
      .from("asset_versions")
      .select("id, version, created_at, submitted_by, change_summary, file_name, mime_type, storage_path, reviews(stage), version_disclosures(kind_id, text, placement)")
      .eq("asset_id", asset.dbId)
      .order("version", { ascending: false }),
    supabase.from("disclosure_kinds").select("id, name, default_text, applies_products, applies_channels, affiliate_only").order("sort_order"),
    supabase.from("reviews").select("stage, visited_stages").eq("asset_id", asset.dbId),
    canReadAudit
      ? supabase
          .from("audit_events")
          .select("id, created_at, actor_id, action, target, asset_versions(version)")
          .eq("asset_id", asset.dbId)
          .order("id", { ascending: false })
          .limit(200)
      : Promise.resolve({ data: null }),
  ]);

  if (!review.data) return null;

  /* pitfalls for these checklist items, and which were recorded on them */
  const itemRows = items.data ?? [];
  const [{ data: pitfallRows }, { data: sightings }] = await Promise.all([
    supabase
      .from("pitfalls")
      .select("id, template_item_id, title, guidance, status, proposed_by, pitfall_sightings(count)")
      .in("status", ["pending", "active"])
      .in("template_item_id", [...new Set(itemRows.map((i) => i.template_item_id))]),
    supabase.from("pitfall_sightings").select("pitfall_id, checklist_item_id").in("checklist_item_id", itemRows.map((i) => i.id)),
  ]);
  const seenOn = new Set((sightings ?? []).map((x) => `${x.pitfall_id}:${x.checklist_item_id}`));
  const pitfallTitle = new Map((pitfallRows ?? []).map((p) => [p.id, p.title]));
  const aiPitfall = new Map<string, string>();
  const precheckResults = review.data.asset_versions?.ai_prechecks?.results;
  if (Array.isArray(precheckResults))
    for (const r of precheckResults as { code?: string; pitfall?: string | null }[]) if (r.code && r.pitfall) aiPitfall.set(r.code, r.pitfall);

  /* checklist, grouped by regulation in template order */
  const groups = new Map<string, ChecklistGroup>();
  for (const it of itemRows) {
    const g = groups.get(it.regulation) ?? {
      regulation: it.regulation,
      name: it.checklist_template_items?.checklist_templates?.name ?? it.regulation,
      items: [],
    };
    g.items.push({
      id: it.id,
      code: it.code,
      title: it.title,
      guidance: it.guidance,
      result: it.result,
      note: it.note,
      completedBy: it.completed_by,
      carriedFrom: it.carried_from,
      ai: it.ai_verdict
        ? { verdict: it.ai_verdict, finding: it.ai_finding, override: it.ai_override, pitfall: pitfallTitle.get(aiPitfall.get(it.code) ?? "") ?? null }
        : null,
      pitfalls: (pitfallRows ?? [])
        .filter((p) => p.template_item_id === it.template_item_id)
        .map((p) => ({
          id: p.id,
          title: p.title,
          guidance: p.guidance,
          status: p.status as "pending" | "active",
          seen: p.pitfall_sightings[0]?.count ?? 0,
          proposedBy: p.proposed_by,
          onThisItem: seenOn.has(`${p.id}:${it.id}`),
        }))
        .sort((a, b) => b.seen - a.seen),
    });
    groups.set(it.regulation, g);
  }

  /* comments: top-level with replies; pins numbered in order of creation */
  const top: CommentItem[] = [];
  const byId = new Map<string, CommentItem>();
  let pin = 0;
  for (const c of comments.data ?? []) {
    if (c.parent_id) {
      byId.get(c.parent_id)?.replies.push({ id: c.id, authorId: c.author_id, when: fmtWhen(c.created_at, now), body: c.body });
      continue;
    }
    const item: CommentItem = {
      id: c.id,
      authorId: c.author_id,
      when: fmtWhen(c.created_at, now),
      body: c.body,
      code: c.review_checklist_items?.code ?? null,
      checklistItemId: c.checklist_item_id,
      anchor: parseAnchor(c.anchor),
      pin: null,
      resolved: !!c.resolved_at,
      version: c.asset_versions?.version ?? asset.version,
      replies: [],
    };
    if (item.anchor) item.pin = ++pin;
    byId.set(c.id, item);
    top.push(item);
  }

  /* signed links to the stored files (seeded demo versions have none, so they fall back to the drawn preview) */
  const paths = (versions.data ?? []).map((v) => v.storage_path);
  const signed = paths.length ? (await supabase.storage.from("asset-files").createSignedUrls(paths, 3600)).data ?? [] : [];
  const urlFor = new Map(signed.filter((x) => x.signedUrl && !x.error).map((x) => [x.path, x.signedUrl]));

  /* versions with each review's outcome */
  const versionItems: VersionItem[] = (versions.data ?? []).map((v) => {
    const raw = (Array.isArray(v.reviews) ? v.reviews[0]?.stage : (v.reviews as { stage: DbStage } | null)?.stage) as DbStage | undefined;
    const st: Stage = raw ? STAGE_FROM_DB[raw] : "submitted";
    const superseded = raw === "superseded";
    return {
      id: v.id,
      version: v.version,
      date: fmtUpdated(v.created_at, now),
      byId: v.submitted_by,
      summary: v.change_summary ?? "",
      outcome: superseded ? "Replaced by a newer version" : raw === "revisions" ? "Changes requested" : stageLabel(st),
      tone: superseded ? "plain" : raw === "revisions" ? "warn" : stageTone(st),
      fileName: v.file_name,
      mimeType: v.mime_type,
      fileUrl: urlFor.get(v.storage_path) ?? null,
      restoredFrom: Number((v.change_summary ?? "").match(/^Restored from v(\d+)/)?.[1]) || null,
    };
  });

  /* required disclosures for this product / channel / affiliate status */
  const cat: DbCategory = PRODUCT_TO_DB[asset.product];
  const ch: DbChannel = CHANNEL_TO_DB[asset.channel];
  const isAffiliate = !!asset.affiliate || asset.channel === "Affiliate page";
  const required = (kinds.data ?? []).filter(
    (k) =>
      (!k.applies_products || k.applies_products.includes(cat)) &&
      (!k.applies_channels || k.applies_channels.includes(ch)) &&
      (!k.affiliate_only || isAffiliate),
  );
  const disclosuresByVersion: Record<number, DisclosureItem[]> = {};
  for (const v of versions.data ?? []) {
    const present = new Map((v.version_disclosures ?? []).map((d) => [d.kind_id, d]));
    disclosuresByVersion[v.version] = required.map((k) => {
      const d = present.get(k.id);
      return {
        kind: k.name,
        text: d?.text ?? k.default_text ?? "",
        placement: d ? PLACEMENT_LABEL[d.placement] ?? d.placement : "Not provided",
        present: !!d,
      };
    });
  }
  const disclosures = disclosuresByVersion[asset.version] ?? [];

  const everVisited = [
    ...new Set((allReviews.data ?? []).flatMap((r) => [...(r.visited_stages ?? []), r.stage]).map((st) => STAGE_FROM_DB[st as DbStage])),
  ];

  const rv = review.data;
  return {
    asset,
    review: {
      id: rv.id,
      escalationReason: rv.escalation_reason,
      finalSignoffBy: rv.final_signoff_by,
      finalSignoffAt: rv.final_signoff_at,
      brandApprovedBy: rv.brand_approved_by,
      submittedBy: rv.asset_versions?.submitted_by ?? null,
      revisionNote: rv.revision_note,
      revisionBy: rv.revision_requested_by,
      precheck: rv.asset_versions?.ai_prechecks
        ? {
            status: rv.asset_versions.ai_prechecks.status as "done" | "skipped" | "error",
            reason: rv.asset_versions.ai_prechecks.status_reason,
            model: rv.asset_versions.ai_prechecks.model,
          }
        : null,
    },
    checklist: [...groups.values()],
    comments: top,
    versions: versionItems,
    disclosures,
    disclosuresByVersion,
    everVisited,
    audit:
      audit.data?.map((e) => ({
        id: e.id,
        at: fmtStamp(e.created_at),
        actorId: e.actor_id,
        action: e.action,
        target: e.target,
        version: e.asset_versions?.version ?? null,
      })) ?? null,
  };
}
