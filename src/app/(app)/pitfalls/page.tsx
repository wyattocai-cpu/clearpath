import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PitfallsView, type PitfallRow } from "./pitfalls-view";

export const metadata: Metadata = { title: "Common pitfalls · Clearpath" };

export default async function PitfallsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/pitfalls");
  const canApprove = user.perms["pitfall.approve"] === "on";
  const canPropose = user.perms["pitfall.propose"] === "on";
  if (!canApprove && !canPropose) redirect("/");

  const supabase = await createClient();
  const { data } = await supabase
    .from("pitfalls")
    .select(
      "id, title, guidance, example, status, proposed_by, proposed_at, decided_by, decided_at, decision_note, pitfall_sightings(count), checklist_template_items(code, title), source:review_checklist_items!pitfalls_source_item_id_fkey(reviews(assets(code, title)))",
    )
    .order("proposed_at", { ascending: false });

  const rows: PitfallRow[] = (data ?? []).map((p) => ({
    id: p.id,
    title: p.title,
    guidance: p.guidance,
    example: p.example,
    status: p.status,
    proposedBy: p.proposed_by,
    proposedAt: p.proposed_at,
    decidedBy: p.decided_by,
    decidedAt: p.decided_at,
    note: p.decision_note,
    seen: p.pitfall_sightings[0]?.count ?? 0,
    itemCode: p.checklist_template_items?.code ?? "",
    itemTitle: p.checklist_template_items?.title ?? "",
    source: p.source?.reviews?.assets ? { code: p.source.reviews.assets.code, title: p.source.reviews.assets.title } : null,
  }));
  return <PitfallsView rows={rows} canApprove={canApprove} />;
}
