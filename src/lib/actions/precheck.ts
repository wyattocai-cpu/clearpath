"use server";

import { createHash } from "node:crypto";
import { PRECHECK_MODEL, PRECHECK_PROMPT_VERSION, PrecheckError, runPrecheck, unsupportedReason, type CheckItem, type PrecheckResult } from "@/lib/ai/precheck";
import { PRODUCT_FROM_DB, CHANNEL_FROM_DB } from "@/lib/data/map";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";

export type PrecheckItem = PrecheckResult & { title: string; isBlocker: boolean };
export type PrecheckOutcome =
  | { ok: true; precheckId: string | null; status: "done"; results: PrecheckItem[] }
  | { ok: true; precheckId: string | null; status: "skipped" | "error"; reason: string }
  | { ok: false; error: string };

/**
 * Check an uploaded v1 file against its checklist with Claude, before it's submitted.
 * The result is stored with the server's key (submitters can't write pre-checks) and tied to the file's hash.
 * Failures don't block submitting: the outcome says the check didn't run, and why.
 */
export async function runAiPrecheck(input: {
  assetId: string;
  storagePath: string;
  contentHash: string;
  disclosures: { kindId: string; text: string; placement: string }[];
}): Promise<PrecheckOutcome> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const me = claims?.claims?.sub;
  if (!me) return { ok: false, error: "Your session has expired. Sign in again." };
  if (!input.storagePath.startsWith(`${input.assetId}/`)) return { ok: false, error: "That file doesn’t belong to this asset." };

  const { data: asset } = await supabase
    .from("assets")
    .select("id, title, channel, owner_id, affiliate_id, promo_start, promo_end, products(name, category), affiliates(name)")
    .eq("id", input.assetId)
    .single();
  if (!asset || asset.owner_id !== me) return { ok: false, error: "That asset isn’t yours to submit." };

  const admin = createAdminClient();
  const record = async (row: { status: "done" | "skipped" | "error"; reason?: string; results?: PrecheckResult[] }) => {
    if (!admin) return null;
    const { data, error } = await admin
      .from("ai_prechecks")
      .insert({
        asset_id: input.assetId,
        storage_path: input.storagePath,
        content_hash: input.contentHash,
        status: row.status,
        status_reason: row.reason ?? null,
        model: row.status === "done" ? PRECHECK_MODEL : null,
        prompt_version: PRECHECK_PROMPT_VERSION,
        results: (row.results ?? []) as unknown as NonNullable<Json>,
        created_by: me,
      })
      .select("id")
      .single();
    if (error) console.error("ai_prechecks insert failed:", error.message);
    return data?.id ?? null;
  };
  const notRun = async (status: "skipped" | "error", reason: string): Promise<PrecheckOutcome> => ({
    ok: true,
    status,
    reason,
    precheckId: await record({ status, reason }),
  });

  if (asset.channel === "video") return notRun("skipped", "Video assets skip the AI check.");
  if (!admin || !process.env.ANTHROPIC_API_KEY) return notRun("error", "The AI check isn’t set up on this server.");

  // Read the file as uploaded and confirm it's the one the form fingerprinted.
  const { data: blob, error: dlErr } = await supabase.storage.from("asset-files").download(input.storagePath);
  if (dlErr || !blob) return notRun("error", "Couldn’t read the uploaded file.");
  const bytes = Buffer.from(await blob.arrayBuffer());
  if (createHash("sha256").update(bytes).digest("hex") !== input.contentHash) return { ok: false, error: "The uploaded file doesn’t match. Try again." };
  const mimeType = blob.type || "application/octet-stream";
  const tooBig = unsupportedReason(mimeType, bytes.length);
  if (tooBig) return notRun("skipped", tooBig);

  // The checklist that will apply, using the same rules the database uses when it opens the review.
  const category = asset.products?.category;
  const affiliate = !!asset.affiliate_id || asset.channel === "affiliate_page";
  const [{ data: templates }, { data: kinds }] = await Promise.all([
    supabase
      .from("checklist_templates")
      .select("regulation, applies_products, applies_channels, affiliate_only, sort_order, checklist_template_items(code, title, guidance, is_blocker, active, sort_order)")
      .eq("active", true)
      .order("sort_order"),
    supabase.from("disclosure_kinds").select("id, name"),
  ]);
  const items: CheckItem[] = (templates ?? [])
    .filter((t) => (!t.applies_products || (category && t.applies_products.includes(category))) && (!t.applies_channels || t.applies_channels.includes(asset.channel)) && (!t.affiliate_only || affiliate))
    .flatMap((t) =>
      (t.checklist_template_items ?? [])
        .filter((i) => i.active)
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((i) => ({ code: i.code, regulation: t.regulation, title: i.title, guidance: i.guidance, isBlocker: i.is_blocker })),
    );
  if (!items.length) return notRun("skipped", "No checklist items apply to this asset.");

  let results: PrecheckResult[];
  try {
    results = await runPrecheck({
      file: { mimeType, bytes },
      items,
      context: {
        title: asset.title,
        product: category ? `${PRODUCT_FROM_DB[category]} (${asset.products?.name})` : "Unknown",
        channel: CHANNEL_FROM_DB[asset.channel],
        affiliate: asset.affiliates?.name ?? (affiliate ? "yes" : null),
        promoStart: asset.promo_start,
        promoEnd: asset.promo_end,
        disclosures: input.disclosures
          .filter((d) => d.text.trim())
          .map((d) => ({ name: kinds?.find((k) => k.id === d.kindId)?.name ?? "Disclosure", text: d.text.trim(), placement: d.placement })),
        today: new Date().toISOString().slice(0, 10),
      },
    });
  } catch (e) {
    if (e instanceof PrecheckError) return notRun("error", e.message);
    console.error("AI pre-check failed:", e);
    return notRun("error", "The AI check failed unexpectedly.");
  }

  const precheckId = await record({ status: "done", results });
  if (!precheckId) return { ok: true, status: "error", reason: "The AI check ran but couldn’t be saved.", precheckId: null };
  const meta = new Map(items.map((i) => [i.code, i]));
  return {
    ok: true,
    status: "done",
    precheckId,
    results: results.map((r) => ({ ...r, title: meta.get(r.code)!.title, isBlocker: meta.get(r.code)!.isBlocker })),
  };
}
