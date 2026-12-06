"use server";

import { createHash } from "node:crypto";
import { PRECHECK_MODEL, PRECHECK_PROMPT_VERSION, PrecheckError, runPrecheck, unsupportedReason, type CheckItem, type PrecheckResult } from "@/lib/ai/precheck";
import { CHANNEL_FROM_DB, PRODUCT_FROM_DB } from "@/lib/data/map";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Database, Json } from "@/lib/supabase/database.types";

type DbChannel = Database["public"]["Enums"]["channel"];

const PITFALLS_PER_ITEM = 5;

export type PrecheckItem = PrecheckResult & { title: string };
export type PrecheckOutcome =
  | { ok: true; precheckId: string | null; status: "done"; results: PrecheckItem[]; disclosures: { kindId: string; text: string; placement: string }[] }
  | { ok: true; precheckId: string | null; status: "skipped" | "error"; reason: string }
  | { ok: false; error: string };

/**
 * Check a new submission's file against its checklist with Claude, as soon as it's picked.
 * The file sits in the submitter's drafts folder; the asset doesn't exist yet. The result is stored
 * with the server's key (submitters can't write pre-checks) and tied to the submitter and the file's hash.
 * Failures don't block submitting: the outcome says the check didn't run, and why.
 */
export async function runAiPrecheck(input: {
  draftPath: string;
  contentHash: string;
  /** The file's type as picked; storage may report a generic type on download. */
  mimeType: string;
  title: string;
  productId: string;
  channel: DbChannel;
  affiliateId: string | null;
  promoStart: string | null;
  promoEnd: string | null;
}): Promise<PrecheckOutcome> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const me = claims?.claims?.sub;
  if (!me) return { ok: false, error: "Your session has expired. Sign in again." };
  if (!input.draftPath.startsWith(`drafts/${me}/`)) return { ok: false, error: "That file isn’t yours." };
  // The check runs with the server's key, so confirm the caller may submit at all.
  const { data: scope } = await supabase.rpc("my_scope", { perm: "asset.submit" });
  if (!scope || scope === "none") return { ok: false, error: "Your role can’t submit assets." };

  const admin = createAdminClient();
  const record = async (row: { status: "done" | "skipped" | "error"; reason?: string; results?: PrecheckResult[]; pitfallIds?: string[] }) => {
    if (!admin) return null;
    const { data, error } = await admin
      .from("ai_prechecks")
      .insert({
        asset_id: null,
        storage_path: input.draftPath,
        content_hash: input.contentHash,
        status: row.status,
        status_reason: row.reason ?? null,
        model: row.status === "done" ? PRECHECK_MODEL : null,
        prompt_version: PRECHECK_PROMPT_VERSION,
        results: (row.results ?? []) as unknown as NonNullable<Json>,
        pitfall_ids: row.pitfallIds ?? [],
        created_by: me,
      })
      .select("id")
      .single();
    if (error) console.error("ai_prechecks insert failed:", error.message);
    return data?.id ?? null;
  };
  const notRun = async (status: "skipped" | "error", reason: string): Promise<PrecheckOutcome> => ({ ok: true, status, reason, precheckId: await record({ status, reason }) });

  if (input.channel === "video") return notRun("skipped", "Video assets skip the AI check.");
  if (!admin || !process.env.ANTHROPIC_API_KEY) return notRun("error", "The AI check isn’t set up on this server.");

  const [{ data: product }, { data: aff }, { data: blob, error: dlErr }] = await Promise.all([
    supabase.from("products").select("name, category").eq("id", input.productId).single(),
    input.affiliateId ? supabase.from("affiliates").select("name").eq("id", input.affiliateId).single() : Promise.resolve({ data: null }),
    supabase.storage.from("asset-files").download(input.draftPath),
  ]);
  if (!product) return { ok: false, error: "Unknown product." };
  if (dlErr || !blob) return notRun("error", "Couldn’t read the uploaded file.");

  // Confirm it's the file the form fingerprinted.
  const bytes = Buffer.from(await blob.arrayBuffer());
  if (createHash("sha256").update(bytes).digest("hex") !== input.contentHash) return { ok: false, error: "The uploaded file doesn’t match. Try again." };
  const mimeType = input.mimeType;
  const tooBig = unsupportedReason(mimeType, bytes.length);
  if (tooBig) return notRun("skipped", tooBig);

  // The checklist and disclosures that will apply, by the same rules the database and form use.
  const category = product.category;
  const affiliate = !!input.affiliateId || input.channel === "affiliate_page";
  const fits = (x: { applies_products: string[] | null; applies_channels: string[] | null; affiliate_only: boolean }) =>
    (!x.applies_products || x.applies_products.includes(category)) && (!x.applies_channels || x.applies_channels.includes(input.channel)) && (!x.affiliate_only || affiliate);
  const [{ data: templates }, { data: kinds }] = await Promise.all([
    supabase
      .from("checklist_templates")
      .select("regulation, applies_products, applies_channels, affiliate_only, sort_order, checklist_template_items(id, code, title, guidance, active, sort_order)")
      .eq("active", true)
      .order("sort_order"),
    supabase.from("disclosure_kinds").select("id, name, default_text, applies_products, applies_channels, affiliate_only").order("sort_order"),
  ]);
  const templateItems = (templates ?? []).filter(fits).flatMap((t) =>
    (t.checklist_template_items ?? [])
      .filter((i) => i.active)
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((i) => ({ ...i, regulation: t.regulation })),
  );
  const needed = (kinds ?? []).filter(fits);
  if (!templateItems.length) return notRun("skipped", "No checklist items apply to this asset.");

  // Approved pitfalls for these items, most-seen first, at most a few per item so the prompt stays focused.
  const { data: pitfallRows } = await admin
    .from("pitfalls")
    .select("id, template_item_id, title, guidance, example, pitfall_sightings(count)")
    .eq("status", "active")
    .in("template_item_id", templateItems.map((i) => i.id));
  const refToId = new Map<string, string>();
  const pitfallsFor = (itemId: string) =>
    (pitfallRows ?? [])
      .filter((p) => p.template_item_id === itemId)
      .sort((a, b) => (b.pitfall_sightings[0]?.count ?? 0) - (a.pitfall_sightings[0]?.count ?? 0))
      .slice(0, PITFALLS_PER_ITEM)
      .map((p) => {
        const ref = `P${refToId.size + 1}`;
        refToId.set(ref, p.id);
        return { ref, title: p.title, guidance: p.guidance, example: p.example };
      });
  const items: CheckItem[] = templateItems.map((i) => ({
    code: i.code,
    regulation: i.regulation,
    title: i.title,
    guidance: i.guidance,
    pitfalls: pitfallsFor(i.id),
  }));

  let out: Awaited<ReturnType<typeof runPrecheck>>;
  try {
    out = await runPrecheck({
      file: { mimeType, bytes },
      items,
      context: {
        title: input.title.trim() || "(untitled)",
        product: `${PRODUCT_FROM_DB[category]} (${product.name})`,
        channel: CHANNEL_FROM_DB[input.channel],
        affiliate: aff?.name ?? (affiliate ? "yes" : null),
        promoStart: input.promoStart,
        promoEnd: input.promoEnd,
        disclosureKinds: needed.map((k) => ({ name: k.name, example: k.default_text })),
        today: new Date().toISOString().slice(0, 10),
      },
    });
  } catch (e) {
    if (e instanceof PrecheckError) return notRun("error", e.message);
    console.error("AI pre-check failed:", e);
    return notRun("error", "The AI check failed unexpectedly.");
  }

  // Store pitfall ids, not prompt refs.
  const results = out.results.map((r) => ({ ...r, pitfall: r.pitfall ? (refToId.get(r.pitfall) ?? null) : null }));
  const precheckId = await record({ status: "done", results, pitfallIds: [...refToId.values()] });
  if (!precheckId) return { ok: true, status: "error", reason: "The AI check ran but couldn’t be saved.", precheckId: null };
  const meta = new Map(items.map((i) => [i.code, i]));
  const kindByName = new Map(needed.map((k) => [k.name.toLowerCase(), k.id]));
  return {
    ok: true,
    status: "done",
    precheckId,
    results: results.map((r) => ({ ...r, title: meta.get(r.code)!.title })),
    disclosures: out.disclosures.flatMap((d) => {
      const kindId = kindByName.get(d.name.toLowerCase());
      return kindId ? [{ kindId, text: d.text, placement: d.placement }] : [];
    }),
  };
}
