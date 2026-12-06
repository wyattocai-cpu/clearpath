"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";
import type { PermState, RoleKey } from "@/lib/mock-data";
import type { ActionResult } from "./review";

type DbRole = Database["public"]["Enums"]["app_role"];
type DbScope = Database["public"]["Enums"]["perm_scope"];

const ROLE_DB: Record<RoleKey, DbRole> = { SUB: "submitter", AFF: "affiliate", REV: "reviewer", LEG: "legal", PRN: "principal", BRD: "brand", ADM: "admin" };
const SCOPE_DB: Record<PermState, DbScope> = { on: "allowed", own: "own", off: "none" };

async function isAdmin(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { data } = await supabase.rpc("can", { perm: "admin.permissions" });
  return data === true;
}

/** Save permission matrix changes. RLS and the fixed-rule trigger enforce this too; each change is audited by the DB. */
export async function savePermissions(changes: { perm: string; role: RoleKey; to: PermState }[]): Promise<ActionResult> {
  const supabase = await createClient();
  if (!(await isAdmin(supabase))) return { ok: false, error: "Only admins can change permissions." };
  for (const c of changes) {
    const { error, count } = await supabase
      .from("role_permissions")
      .update({ scope: SCOPE_DB[c.to] }, { count: "exact" })
      .eq("role", ROLE_DB[c.role])
      .eq("permission_key", c.perm);
    if (error) return { ok: false, error: error.message };
    if (!count) return { ok: false, error: `Couldn’t change ${c.perm} for ${c.role}.` };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function setUserActive(userId: string, active: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  if (!(await isAdmin(supabase))) return { ok: false, error: "Only admins can change users." };
  const { data: me } = await supabase.auth.getClaims();
  if (me?.claims?.sub === userId && !active) return { ok: false, error: "You can’t deactivate yourself." };
  const { error, count } = await supabase.from("profiles").update({ active }, { count: "exact" }).eq("id", userId);
  if (error) return { ok: false, error: error.message };
  if (!count) return { ok: false, error: "Couldn’t update that user." };
  revalidatePath("/", "layout");
  return { ok: true };
}
