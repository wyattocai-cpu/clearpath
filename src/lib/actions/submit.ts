"use server";

import { revalidatePath } from "next/cache";
import { deliverEmailsSoon } from "@/lib/email/outbox";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";

type DbChannel = Database["public"]["Enums"]["channel"];
type ChangeType = Database["public"]["Enums"]["change_type"];

export type StartResult = { ok: true; assetId: string; code: string } | { ok: false; error: string };
export type FinishResult = { ok: true; code: string } | { ok: false; error: string };

const clean = (m: string) => m.replace(/^.*?ERROR:\s*/, "");

/**
 * Step 1 of a submission: create the asset (new submissions) or update its promo dates (new versions),
 * so the file can be uploaded under the asset's folder (storage policy keys on the asset id).
 */
export async function startSubmission(input: {
  assetId?: string;
  title: string;
  productId: string;
  channel: DbChannel;
  affiliateId: string | null;
  promoStart: string | null;
  promoEnd: string | null;
}): Promise<StartResult> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const me = claims?.claims?.sub;
  if (!me) return { ok: false, error: "Your session has expired. Sign in again." };

  if (input.assetId) {
    const { data, error } = await supabase
      .from("assets")
      .update({ promo_start: input.promoStart, promo_end: input.promoEnd })
      .eq("id", input.assetId)
      .select("id, code")
      .single();
    if (error || !data) return { ok: false, error: error ? clean(error.message) : "That asset isn’t yours to update." };
    return { ok: true, assetId: data.id, code: data.code };
  }

  if (!input.title.trim()) return { ok: false, error: "Give the asset a name." };
  const { data, error } = await supabase
    .from("assets")
    .insert({
      title: input.title.trim(),
      product_id: input.productId,
      channel: input.channel,
      affiliate_id: input.affiliateId,
      owner_id: me,
      promo_start: input.promoStart,
      promo_end: input.promoEnd,
    })
    .select("id, code")
    .single();
  if (error) return { ok: false, error: error.code === "42501" ? "Your role can’t create submissions." : clean(error.message) };
  return { ok: true, assetId: data.id, code: data.code };
}

/** Step 3: record the uploaded file as a new version (opens a review and its checklist) with its disclosures. */
export async function finishSubmission(input: {
  assetId: string;
  storagePath: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  contentHash: string;
  changeType: ChangeType;
  summary: string;
  notes: string;
  /** Optional "needed by" date; becomes the review's due date. */
  dueDate: string | null;
  disclosures: { kindId: string; text: string; placement: string }[];
  /** The AI pre-check of this file, and the submitter's reason for each flag they overrode. */
  precheckId?: string | null;
  overrides?: Record<string, string>;
}): Promise<FinishResult> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const me = claims?.claims?.sub;
  if (!me) return { ok: false, error: "Your session has expired. Sign in again." };

  const { data: version, error } = await supabase
    .from("asset_versions")
    .insert({
      asset_id: input.assetId,
      version: 0, // numbered by the database
      storage_path: input.storagePath,
      file_name: input.fileName,
      mime_type: input.mimeType,
      file_size: input.fileSize,
      content_hash: input.contentHash,
      change_type: input.changeType,
      change_summary: input.summary.trim() || null,
      reviewer_notes: input.notes.trim() || null,
      due_date: input.dueDate || null,
      precheck_id: input.precheckId ?? null,
      precheck_overrides: input.precheckId && input.overrides ? input.overrides : null,
      submitted_by: me,
    })
    .select("id")
    .single();
  if (error) return { ok: false, error: error.code === "42501" ? "You can’t submit a version of this asset." : clean(error.message) };

  const rows = input.disclosures.filter((d) => d.text.trim());
  if (rows.length) {
    const { error: dErr } = await supabase
      .from("version_disclosures")
      .insert(rows.map((d) => ({ version_id: version.id, kind_id: d.kindId, text: d.text.trim(), placement: d.placement })));
    if (dErr) return { ok: false, error: `Submitted, but the disclosures weren’t saved: ${clean(dErr.message)}` };
  }

  const { data: asset } = await supabase.from("assets").select("code").eq("id", input.assetId).single();
  revalidatePath("/", "layout");
  deliverEmailsSoon(); // the submitter's confirmation and the reviewers' heads-up
  return { ok: true, code: asset?.code ?? "" };
}
