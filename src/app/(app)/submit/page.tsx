import type { Metadata } from "next";
import Link from "next/link";
import { getSessionUser } from "@/lib/auth/session";
import { listAssets } from "@/lib/data/queries";
import { createClient } from "@/lib/supabase/server";
import { SubmitForm, type SubmitRefData } from "./submit-form";

export const metadata: Metadata = { title: "New submission · Clearpath" };

export default async function SubmitPage({ searchParams }: PageProps<"/submit">) {
  const { asset: code } = await searchParams;
  const user = await getSessionUser();
  // Only people who can submit see the form (the database refuses the rest anyway).
  if ((user?.perms["asset.submit"] ?? "off") === "off")
    return (
      <div style={{ maxWidth: 560 }}>
        <h1>New submission</h1>
        <p className="muted" style={{ marginTop: 8 }}>
          Your role can’t submit assets. Submitters and affiliate partners send assets in for review; reviewers can’t submit
          work they might review.
        </p>
        <p style={{ marginTop: 16 }}>
          <Link href="/" className="btn">Back to the queue</Link>
        </p>
      </div>
    );
  const supabase = await createClient();
  const [{ data: products }, { data: affiliates }, { data: kinds }, { data: templates }, { data: profile }, assets, { data: pitfalls }] = await Promise.all([
    supabase.from("products").select("id, name, category").eq("active", true).order("category"),
    supabase.from("affiliates").select("id, name").eq("active", true).order("name"),
    supabase.from("disclosure_kinds").select("id, name, default_text, applies_products, applies_channels, affiliate_only").order("sort_order"),
    supabase
      .from("checklist_templates")
      .select("regulation, name, applies_products, applies_channels, affiliate_only, sort_order, checklist_template_items(code, title, active, sort_order)")
      .eq("active", true)
      .order("sort_order"),
    user ? supabase.from("profiles").select("affiliate_id").eq("id", user.id).single() : Promise.resolve({ data: null }),
    typeof code === "string" ? listAssets() : Promise.resolve([]),
    supabase.from("pitfalls").select("id, title, guidance, example, checklist_template_items(code), pitfall_sightings(count)").eq("status", "active"),
  ]);

  const base = typeof code === "string" ? assets.find((a) => a.id === code.toUpperCase()) : undefined;
  let baseRow: SubmitRefData["base"] = null;
  if (base?.dbId) {
    const [{ data: a }, { data: discs }, { data: v }, { data: rv }, { data: fails }] = await Promise.all([
      supabase.from("assets").select("id, code, title, product_id, channel, affiliate_id, promo_start, promo_end").eq("id", base.dbId).single(),
      supabase.from("version_disclosures").select("kind_id, text, placement").eq("version_id", base.versionId!),
      supabase.from("asset_versions").select("change_type, change_summary, reviewer_notes").eq("id", base.versionId!).single(),
      supabase.from("reviews").select("stage, revision_note, profiles!reviews_revision_requested_by_fkey(full_name)").eq("id", base.reviewId!).single(),
      supabase.from("review_checklist_items").select("code, title, note").eq("review_id", base.reviewId!).eq("result", "fail").order("sort_order"),
    ]);
    if (a)
      baseRow = {
        ...a,
        version: base.version,
        ownerId: base.ownerId,
        disclosures: discs ?? [],
        changeType: v?.change_type ?? "material",
        summary: v?.change_summary ?? "",
        notes: v?.reviewer_notes ?? "",
        dueDate: base.dueISO ?? null,
        toFix:
          rv?.stage === "revisions"
            ? { note: rv.revision_note, by: rv.profiles?.full_name ?? null, items: fails ?? [] }
            : null,
      };
  }

  const ref: SubmitRefData = {
    products: products ?? [],
    affiliates: affiliates ?? [],
    kinds: kinds ?? [],
    templates: (templates ?? []).map((t) => ({
      regulation: t.regulation,
      name: t.name,
      applies_products: t.applies_products,
      applies_channels: t.applies_channels,
      affiliate_only: t.affiliate_only,
      items: (t.checklist_template_items ?? []).filter((i) => i.active).sort((x, y) => x.sort_order - y.sort_order),
    })),
    myAffiliateId: profile?.affiliate_id ?? null,
    pitfalls: (pitfalls ?? [])
      .map((p) => ({ id: p.id, code: p.checklist_template_items?.code ?? "", title: p.title, guidance: p.guidance, example: p.example, seen: p.pitfall_sightings[0]?.count ?? 0 }))
      .sort((a, b) => b.seen - a.seen),
    base: baseRow,
  };
  return <SubmitForm ref_={ref} />;
}
