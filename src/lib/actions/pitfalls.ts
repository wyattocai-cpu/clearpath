"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

/*
 * Common pitfalls. The database enforces who may do what (pitfall.propose /
 * pitfall.approve, separation of duties, failed items only) and audits it.
 */

export type PitfallResult = { ok: true } | { ok: false; error: string };

function fail(message: string | undefined): PitfallResult {
  return { ok: false, error: message?.replace(/^.*?ERROR:\s*/, "") || "Something went wrong." };
}

function done(): PitfallResult {
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Propose a pitfall from a failed checklist item. It starts pending. */
export async function proposePitfall(input: { checklistItemId: string; title: string; guidance: string; example?: string }): Promise<PitfallResult> {
  const title = input.title.trim();
  const guidance = input.guidance.trim();
  if (title.length < 3) return { ok: false, error: "Give the pitfall a short title." };
  if (guidance.length < 10) return { ok: false, error: "Say what to look for (a sentence or two)." };
  const supabase = await createClient();
  const { data: item } = await supabase.from("review_checklist_items").select("template_item_id").eq("id", input.checklistItemId).single();
  if (!item) return { ok: false, error: "That checklist item isn’t available." };
  const { error } = await supabase.from("pitfalls").insert({
    template_item_id: item.template_item_id,
    source_item_id: input.checklistItemId,
    title,
    guidance,
    example: input.example?.trim() || null,
  });
  return error ? fail(error.message) : done();
}

/** Record that a known pitfall happened again on this failed item. */
export async function markPitfallSeen(pitfallId: string, checklistItemId: string): Promise<PitfallResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("pitfall_sightings").insert({ pitfall_id: pitfallId, checklist_item_id: checklistItemId });
  if (error?.code === "23505") return done(); // already recorded
  return error ? fail(error.message) : done();
}

/** Withdraw your own pending proposal. */
export async function withdrawPitfall(pitfallId: string): Promise<PitfallResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("pitfalls").delete().eq("id", pitfallId).select("id");
  if (error) return fail(error.message);
  if (!data?.length) return { ok: false, error: "Only your own pending proposals can be withdrawn." };
  return done();
}

/** Approve, reject or retire a pitfall, optionally rewording it (principals and admins). */
export async function decidePitfall(
  pitfallId: string,
  decision: "active" | "rejected" | "retired" | "edit",
  edits: { title?: string; guidance?: string; example?: string | null; note?: string } = {},
): Promise<PitfallResult> {
  const supabase = await createClient();
  const patch: { status?: "active" | "rejected" | "retired"; title?: string; guidance?: string; example?: string | null; decision_note?: string | null } = {};
  if (decision !== "edit") patch.status = decision;
  if (edits.title !== undefined) patch.title = edits.title.trim();
  if (edits.guidance !== undefined) patch.guidance = edits.guidance.trim();
  if (edits.example !== undefined) patch.example = edits.example?.trim() || null;
  if (edits.note !== undefined) patch.decision_note = edits.note.trim() || null;
  const { data, error } = await supabase.from("pitfalls").update(patch).eq("id", pitfallId).select("id");
  if (error) return fail(error.message.includes("check constraint") ? "The title needs 3–120 characters and what to look for 10–600." : error.message);
  if (!data?.length) return { ok: false, error: "Only principals and admins can decide on pitfalls." };
  return done();
}
