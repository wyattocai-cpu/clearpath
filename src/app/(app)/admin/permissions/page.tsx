import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { ROLE_KEY, SCOPE_STATE } from "@/lib/auth/session";
import { listPermissions, listUsers } from "@/lib/data/queries";
import { createClient } from "@/lib/supabase/server";
import { ROLES, type PermState, type RoleKey } from "@/lib/domain";
import { PermissionsView, type Matrix } from "./permissions-view";

export const metadata: Metadata = { title: "Permissions · Clearpath" };

export default async function PermissionsPage() {
  const supabase = await createClient();
  const [user, users, permissions, { data: rows }, { data: rules }] = await Promise.all([
    getSessionUser(),
    listUsers(),
    listPermissions(),
    supabase.from("role_permissions").select("role, permission_key, scope, updated_at, updated_by"),
    supabase.from("fixed_permission_rules").select("role, permission_key, reason"),
  ]);

  // Only admins manage permissions; everyone else sees their own on the Profile page.
  if (user?.perms["admin.permissions"] !== "on") redirect("/profile");

  const matrix: Matrix = Object.fromEntries(
    permissions.map((p) => [p.key, Object.fromEntries(ROLES.map((r) => [r.key, "off" as PermState])) as Record<RoleKey, PermState>]),
  );
  for (const r of rows ?? []) {
    const role = ROLE_KEY[r.role];
    if (matrix[r.permission_key] && role) matrix[r.permission_key][role] = SCOPE_STATE[r.scope] ?? "off";
  }
  const locked: Record<string, string> = {};
  for (const r of rules ?? []) locked[`${r.permission_key}:${ROLE_KEY[r.role]}`] = r.reason;

  const latest = [...(rows ?? [])].filter((r) => r.updated_by).sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
  const lastChanged = latest
    ? `${users.find((u) => u.id === latest.updated_by)?.name ?? "an admin"} · ${new Date(latest.updated_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`
    : null;

  return (
    <PermissionsView
      key={latest?.updated_at ?? "initial"}
      permissions={permissions}
      matrix={matrix}
      locked={locked}
      lastChanged={lastChanged}
      users={users}
      isAdmin={user?.perms["admin.permissions"] === "on"}
    />
  );
}
