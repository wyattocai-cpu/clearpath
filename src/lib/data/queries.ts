import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { PERM_GROUP_FROM_DB, type Permission, type RoleKey } from "@/lib/domain";
import { PRODUCT_FROM_DB } from "./map";
import { ROLE_KEY } from "@/lib/auth/session";
import { assetFromRow } from "./map";

/** Every asset the signed-in user may see (RLS scopes the rows). */
export const listAssets = cache(async () => {
  const supabase = await createClient();
  const [{ data: rows, error }, { data: affiliates }] = await Promise.all([
    supabase.from("asset_queue").select("*").order("code", { ascending: false }),
    supabase.from("affiliates").select("id, name"),
  ]);
  if (error) throw new Error(`Couldn't load assets: ${error.message}`);
  const names = new Map((affiliates ?? []).map((a) => [a.id, a.name]));
  const now = new Date();
  return (rows ?? []).map((r) => assetFromRow(r, names, now));
});

export type DirectoryUser = { id: string; name: string; email: string; roles: RoleKey[]; active: boolean; lastActive: string | null };

/** People, for names and avatars everywhere (profiles are readable by any signed-in user). */
export const listUsers = cache(async (): Promise<DirectoryUser[]> => {
  const supabase = await createClient();
  const [{ data: profiles }, { data: roles }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, email, active, last_active_at").order("full_name"),
    supabase.from("user_roles").select("user_id, role"),
  ]);
  return (profiles ?? []).map((p) => ({
    id: p.id,
    name: p.full_name,
    email: p.email,
    active: p.active,
    lastActive: p.last_active_at,
    roles: (roles ?? []).filter((r) => r.user_id === p.id).map((r) => ROLE_KEY[r.role]),
  }));
});

export type NotificationItem = { id: string; kind: string; text: string; href: string | null; read: boolean; createdAt: string };

const KIND_LABEL: Record<string, string> = {
  promo_expiring: "Promo expiring",
  mention: "Mention",
  assignment: "Assigned",
  escalation: "Escalated",
  changes_requested: "Changes requested",
  nudge: "Nudge",
};

export const listNotifications = cache(async (): Promise<NotificationItem[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("notifications")
    .select("id, kind, body, read_at, created_at, assets(code)")
    .order("created_at", { ascending: false })
    .limit(12);
  return (data ?? []).map((n) => ({
    id: n.id,
    kind: KIND_LABEL[n.kind] ?? n.kind,
    text: n.body,
    href: n.assets?.code ? `/assets/${n.assets.code}` : null,
    read: !!n.read_at,
    createdAt: n.created_at,
  }));
});

export type Catalog = {
  /** Active products, with their category's display label. */
  products: { id: string; name: string; label: string }[];
  /** Active affiliate partners. */
  affiliates: { id: string; name: string }[];
};

/** Products and affiliates, for filters and labels. */
export const listCatalog = cache(async (): Promise<Catalog> => {
  const supabase = await createClient();
  const [{ data: products }, { data: affiliates }] = await Promise.all([
    supabase.from("products").select("id, name, category").eq("active", true).order("category"),
    supabase.from("affiliates").select("id, name").eq("active", true).order("name"),
  ]);
  return {
    products: (products ?? []).map((p) => ({ id: p.id, name: p.name, label: PRODUCT_FROM_DB[p.category] })),
    affiliates: affiliates ?? [],
  };
});

/** The permissions catalogue, in display order. */
export const listPermissions = cache(async (): Promise<Permission[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("permissions").select("key, name, grp, sort_order").order("sort_order");
  return (data ?? []).map((p) => ({ key: p.key, name: p.name, group: PERM_GROUP_FROM_DB[p.grp] ?? "Assets" }));
});

/** Unread notifications for the signed-in user (RLS scopes to their own), counted in full. */
export const countUnreadNotifications = cache(async (): Promise<number> => {
  const supabase = await createClient();
  const { count } = await supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
  return count ?? 0;
});
