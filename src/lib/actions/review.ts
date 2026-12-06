"use server";

import { deliverEmailsSoon } from "@/lib/email/outbox";
import { findMentions } from "@/lib/mentions";
import { refresh, revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";

type DbStage = Database["public"]["Enums"]["workflow_stage"];
type DbRisk = Database["public"]["Enums"]["risk_tier"];
type CheckResult = Database["public"]["Enums"]["check_result"];

export type ActionResult = { ok: true } | { ok: false; error: string };

/** The database enforces every rule; its messages are written for people, so pass them through. */
function fail(message: string | undefined): ActionResult {
  return { ok: false, error: message?.replace(/^.*?ERROR:\s*/, "") || "Something went wrong." };
}

function done(): ActionResult {
  revalidatePath("/", "layout");
  // Comments, moves, assignment and nudges can all create notifications: email them.
  deliverEmailsSoon();
  return { ok: true };
}

async function firstActiveWithRole(supabase: Awaited<ReturnType<typeof createClient>>, role: Database["public"]["Enums"]["app_role"]) {
  const { data } = await supabase.from("user_roles").select("user_id, profiles!user_roles_user_id_fkey(active, full_name)").eq("role", role);
  return data?.filter((r) => r.profiles?.active).sort((a, b) => (a.profiles!.full_name < b.profiles!.full_name ? -1 : 1))[0]?.user_id ?? null;
}

/* ---------------- Checklist ---------------- */

/**
 * Save several checklist results at once (pass / n/a / unchecked), as the workspace batches clicks.
 * Doesn't re-render anything: the workspace already shows these results, and nothing else displays them.
 * The database checks each row (who may complete it, read-only snapshots) and audits each change.
 */
export async function saveCheckResults(changes: { id: string; result: Exclude<CheckResult, "fail"> }[]): Promise<ActionResult> {
  if (!changes.length) return { ok: true };
  if (changes.length > 200) return { ok: false, error: "Too many changes at once." };
  const supabase = await createClient();
  const byResult = new Map<Exclude<CheckResult, "fail">, string[]>();
  for (const c of changes) {
    if (!["pass", "na", "pending"].includes(c.result)) return { ok: false, error: "A failure needs a note." };
    byResult.set(c.result, [...(byResult.get(c.result) ?? []), c.id]);
  }
  const outcomes = await Promise.all(
    [...byResult].map(([result, ids]) => supabase.from("review_checklist_items").update({ result }).in("id", ids).select("id")),
  );
  const failed = outcomes.find((o) => o.error);
  if (failed?.error) return fail(failed.error.message);
  // RLS skips rows the user can't change instead of erroring.
  if (outcomes.reduce((n, o) => n + (o.data?.length ?? 0), 0) < changes.length) return { ok: false, error: "You can’t change some of these checklist items." };
  return { ok: true };
}

/** Set a checklist result. A failure needs a note, which also becomes a comment linked to the item. */
export async function setCheckResult(itemId: string, result: CheckResult, note?: string): Promise<ActionResult> {
  const supabase = await createClient();
  const cleanNote = note?.trim() || null;
  const { data: item, error } = await supabase
    .from("review_checklist_items")
    .update({ result, ...(result === "fail" ? { note: cleanNote } : {}) })
    .eq("id", itemId)
    .select("id, code, review_id, reviews(asset_id, version_id)")
    .single();
  if (error) return fail(error.code === "PGRST116" ? "You can’t change this checklist item." : error.message);

  if (result === "fail" && cleanNote && item.reviews) {
    const { data: me } = await supabase.auth.getClaims();
    const { data: existing } = await supabase.from("comments").select("id").eq("checklist_item_id", itemId).limit(1);
    if (!existing?.length && me?.claims?.sub) {
      await supabase.from("comments").insert({
        asset_id: item.reviews.asset_id,
        version_id: item.reviews.version_id,
        author_id: me.claims.sub,
        body: cleanNote,
        checklist_item_id: itemId,
      });
    }
  }
  // Only this page shows the result and its comment.
  refresh();
  return { ok: true };
}

/* ---------------- Comments ---------------- */

/** Clamp a highlighted area to the asset and round it; null if it's not a real area. */
function cleanAnchor(a: { x: number; y: number; w: number; h: number }) {
  if (![a.x, a.y, a.w, a.h].every(Number.isFinite)) return null;
  const r = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 10_000) / 10_000;
  const x = r(a.x), y = r(a.y);
  const w = r(Math.min(a.w, 1 - x)), h = r(Math.min(a.h, 1 - y));
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

export async function addComment(input: {
  assetId: string;
  versionId: string;
  body: string;
  parentId?: string;
  checklistItemId?: string;
  /** Highlighted area of the asset, as fractions of its width / height. */
  anchor?: { x: number; y: number; w: number; h: number };
}): Promise<ActionResult> {
  const supabase = await createClient();
  const body = input.body.trim();
  if (!body) return fail("Write something first.");
  const anchor = input.anchor ? cleanAnchor(input.anchor) : null;
  if (input.anchor && !anchor) return fail("That highlighted area isn’t on the asset. Draw it again.");
  const { data: me } = await supabase.auth.getClaims();
  if (!me?.claims?.sub) return fail("Your session has expired. Sign in again.");

  // @Full Name mentions → notifications (written by a DB trigger).
  const { data: people } = await supabase.from("profiles").select("id, full_name").eq("active", true);
  const mentions = findMentions(body, (people ?? []).map((p) => ({ id: p.id, name: p.full_name }))).map((p) => p.id);

  const { error } = await supabase.from("comments").insert({
    asset_id: input.assetId,
    version_id: input.versionId,
    author_id: me.claims.sub,
    body,
    parent_id: input.parentId ?? null,
    checklist_item_id: input.checklistItemId ?? null,
    anchor,
    mentions,
  });
  if (error) return fail(error.code === "42501" ? "You can’t comment on this asset." : error.message);
  return done();
}

export async function setCommentResolved(commentId: string, resolved: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("comments")
    .update({ resolved_at: resolved ? new Date().toISOString() : null }, { count: "exact" })
    .eq("id", commentId);
  if (error) return fail(error.message);
  if (!count) return fail("You can’t resolve this comment.");
  return done();
}

/* ---------------- Workflow ---------------- */

export type Move =
  | "send_to_review"
  | "approve"
  | "final_signoff"
  | "request_changes"
  | "escalate"
  | "resolve_escalation"
  | "publish"
  | "pull"
  | "withdraw";

/** Move a review to its next stage. Who may do what is enforced by the reviews_guard trigger. */
export async function moveReview(reviewId: string, move: Move, opts: { reason?: string } = {}): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: rv } = await supabase.from("reviews").select("id, stage, assignee_id, version_id").eq("id", reviewId).single();
  if (!rv) return fail("This review isn’t available to you.");

  const patch: Database["public"]["Tables"]["reviews"]["Update"] = {};
  const to: Record<Move, DbStage> = {
    send_to_review: "checklist_review",
    approve: "principal_signoff",
    final_signoff: "locked",
    request_changes: "revisions",
    escalate: "escalation",
    resolve_escalation: "checklist_review",
    publish: "published",
    pull: "expired",
    withdraw: "withdrawn",
  };
  patch.stage = to[move];

  if (move === "send_to_review" && !rv.assignee_id) return fail("Assign a reviewer first.");
  if (move === "approve") {
    // Hand to the principal for final sign-off.
    const principal = await firstActiveWithRole(supabase, "principal");
    if (principal) patch.assignee_id = principal;
  }
  if (move === "request_changes") {
    if (!opts.reason?.trim()) return fail("Tell the submitter what to change.");
    patch.revision_note = opts.reason.trim();
  }
  if (move === "escalate") {
    if (!opts.reason?.trim()) return fail("Say why this needs Legal.");
    patch.escalation_reason = opts.reason.trim();
    const legal = await firstActiveWithRole(supabase, "legal");
    if (legal) patch.assignee_id = legal;
  }
  if (move === "resolve_escalation") {
    // Back to whoever escalated it.
    const { data: ev } = await supabase
      .from("audit_events")
      .select("actor_id")
      .eq("version_id", rv.version_id)
      .eq("action", "review.stage")
      .eq("target", "escalation")
      .order("id", { ascending: false })
      .limit(1);
    if (ev?.[0]?.actor_id) patch.assignee_id = ev[0].actor_id;
  }

  const { error, count } = await supabase.from("reviews").update(patch, { count: "exact" }).eq("id", reviewId);
  if (error) return fail(error.message);
  if (!count) return fail("You can’t change this review.");
  return done();
}

export async function updateTriage(reviewId: string, patch: { assigneeId?: string | null; risk?: DbRisk; dueDate?: string | null }): Promise<ActionResult> {
  const supabase = await createClient();
  const update: Database["public"]["Tables"]["reviews"]["Update"] = {};
  if (patch.assigneeId !== undefined) update.assignee_id = patch.assigneeId;
  if (patch.risk) update.risk_tier = patch.risk;
  if (patch.dueDate !== undefined) update.due_date = patch.dueDate;
  const { error, count } = await supabase.from("reviews").update(update, { count: "exact" }).eq("id", reviewId);
  if (error) return fail(error.message);
  if (!count) return fail("You can’t change who reviews this, or its risk and due date.");
  return done();
}

export async function brandApprove(reviewId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: me } = await supabase.auth.getClaims();
  const { error, count } = await supabase
    .from("reviews")
    .update({ brand_approved_by: me?.claims?.sub ?? null }, { count: "exact" })
    .eq("id", reviewId);
  if (error) return fail(error.message);
  if (!count) return fail("You can’t give brand approval on this review.");
  return done();
}

/* ---------------- Versions ---------------- */

/**
 * Restore an earlier version by submitting it again as a new version (versions are immutable,
 * so history is kept). The new version gets a fresh review and checklist.
 */
export async function restoreVersion(versionId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: me } = await supabase.auth.getClaims();
  if (!me?.claims?.sub) return fail("Your session has expired. Sign in again.");

  const { data: v } = await supabase
    .from("asset_versions")
    .select("asset_id, version, storage_path, file_name, mime_type, file_size, content_hash, version_disclosures(kind_id, text, placement)")
    .eq("id", versionId)
    .single();
  if (!v) return fail("That version isn’t available to you.");

  const { data: created, error } = await supabase
    .from("asset_versions")
    .insert({
      asset_id: v.asset_id,
      version: 0, // numbered by the database
      storage_path: v.storage_path,
      file_name: v.file_name,
      mime_type: v.mime_type,
      file_size: v.file_size,
      content_hash: v.content_hash,
      change_type: "material",
      change_summary: `Restored from v${v.version}`,
      submitted_by: me.claims.sub,
    })
    .select("id, version")
    .single();
  if (error) return fail(error.code === "42501" ? "Only the asset’s submitter can restore a version." : error.message);

  if (v.version_disclosures?.length) {
    const { error: dErr } = await supabase
      .from("version_disclosures")
      .insert(v.version_disclosures.map((d) => ({ ...d, version_id: created.id })));
    if (dErr) return fail(`Restored as v${created.version}, but its disclosures weren’t copied: ${dErr.message}`);
  }
  return done();
}

/* ---------------- Nudge ---------------- */

/** The submitter asks reviewers to look at a waiting asset (once a day; rules live in nudge_review()). */
export async function nudgeReview(reviewId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("nudge_review", { p_review_id: reviewId });
  if (error) return fail(error.message);
  return done();
}
