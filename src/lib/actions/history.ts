"use server";

import { getSessionUser } from "@/lib/auth/session";
import { stageLabel, type PillTone } from "@/lib/domain";
import { STAGE_FROM_DB, type DbStage } from "@/lib/data/map";
import { createClient } from "@/lib/supabase/server";

export type HistoryVersion = { version: number; at: string; byId: string; summary: string; outcome: string; tone: PillTone };
export type HistoryEvent = { id: number; at: string; actorId: string | null; action: string; target: string | null; version: number | null };
export type AssetHistory = { versions: HistoryVersion[]; audit: HistoryEvent[] | null };

/** How a version's review ended (or where it is now). */
function outcome(stage: DbStage, revisionNote: string | null): { outcome: string; tone: PillTone } {
  if (stage === "superseded") return revisionNote ? { outcome: "Changes requested", tone: "warn" } : { outcome: "Superseded", tone: "plain" };
  if (stage === "published") return { outcome: "Published", tone: "pass" };
  if (stage === "locked") return { outcome: "Approved", tone: "pass" };
  if (stage === "expired") return { outcome: "Expired", tone: "fail" };
  if (stage === "withdrawn") return { outcome: "Withdrawn", tone: "plain" };
  return { outcome: stageLabel(STAGE_FROM_DB[stage]), tone: "accent" };
}

/** An asset's versions and (for people allowed to read it) its audit trail, for the Library drawer. */
export async function getAssetHistory(code: string): Promise<AssetHistory | null> {
  const user = await getSessionUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data: asset } = await supabase.from("assets").select("id").eq("code", code.toUpperCase()).maybeSingle();
  if (!asset) return null;
  const canReadAudit = (user.perms["audit.export"] ?? "off") !== "off";
  const [{ data: versions }, audit] = await Promise.all([
    supabase
      .from("asset_versions")
      .select("version, created_at, submitted_by, change_summary, reviews(stage, revision_note)")
      .eq("asset_id", asset.id)
      .order("version", { ascending: false }),
    canReadAudit
      ? supabase
          .from("audit_events")
          .select("id, created_at, actor_id, action, target, asset_versions(version)")
          .eq("asset_id", asset.id)
          .order("id", { ascending: false })
          .limit(200)
      : Promise.resolve({ data: null }),
  ]);
  const fmt = (ts: string) => new Date(ts).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return {
    versions: (versions ?? []).map((v) => ({
      version: v.version,
      at: fmt(v.created_at),
      byId: v.submitted_by,
      summary: v.change_summary ?? "",
      ...(v.reviews ? outcome(v.reviews.stage, v.reviews.revision_note) : { outcome: "—", tone: "plain" as PillTone }),
    })),
    audit: audit.data
      ? audit.data.map((e) => ({ id: e.id, at: fmt(e.created_at), actorId: e.actor_id, action: e.action, target: e.target, version: e.asset_versions?.version ?? null }))
      : null,
  };
}
