import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { PermState, RoleKey } from "@/lib/mock-data";
import type { Db } from "@/lib/supabase/types";

/** DB enum → UI role key. */
export const ROLE_KEY: Record<string, RoleKey> = {
  submitter: "SUB",
  affiliate: "AFF",
  reviewer: "REV",
  legal: "LEG",
  principal: "PRN",
  brand: "BRD",
  admin: "ADM",
};

export const SCOPE_STATE: Record<string, PermState> = { allowed: "on", own: "own", none: "off" };

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  /** Deactivated users keep their profile but hold no roles in the database. */
  active: boolean;
  roles: RoleKey[];
  /** Best scope across the user's roles, per permission key. */
  perms: Record<string, PermState>;
};

const RANK: Record<PermState, number> = { off: 0, own: 1, on: 2 };

/** The signed-in user with their roles and effective permissions. Null when signed out. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const uid = claims?.claims?.sub;
  if (!uid) return null;
  return loadUser(supabase, uid);
});

/** A user's profile, roles and effective permissions, read with the given client. Null if there's no profile. */
export async function loadUser(supabase: Db, uid: string): Promise<SessionUser | null> {
  const [{ data: profile }, { data: roles }, { data: matrix }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, email, active").eq("id", uid).single(),
    supabase.from("user_roles").select("role").eq("user_id", uid),
    supabase.from("role_permissions").select("role, permission_key, scope"),
  ]);
  if (!profile) return null;

  const roleKeys = (roles ?? []).map((r) => ROLE_KEY[r.role]).filter(Boolean);
  const perms: Record<string, PermState> = {};
  for (const row of matrix ?? []) {
    if (!roleKeys.includes(ROLE_KEY[row.role])) continue;
    const s = SCOPE_STATE[row.scope] ?? "off";
    if (!perms[row.permission_key] || RANK[s] > RANK[perms[row.permission_key]]) perms[row.permission_key] = s;
  }
  return { id: profile.id, name: profile.full_name, email: profile.email, active: profile.active, roles: roleKeys, perms };
}
