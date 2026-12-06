import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Db } from "@/lib/supabase/types";
import type { RoleKey } from "@/lib/mock-data";
import { ROLE_KEY } from "@/lib/auth/session";
import { assetFromRow } from "./map";

/** Every asset the signed-in user may see (RLS scopes the rows). */
export const listAssets = cache(async () => listAssetsWith(await createClient()));

/** The same, with a given client (e.g. one authenticated by an MCP bearer token). */
export async function listAssetsWith(supabase: Db) {
  const [{ data: rows, error }, { data: affiliates }] = await Promise.all([
    supabase.from("asset_queue").select("*").order("code", { ascending: false }),
    supabase.from("affiliates").select("id, name"),
  ]);
  if (error) throw new Error(`Couldn't load assets: ${error.message}`);
  const names = new Map((affiliates ?? []).map((a) => [a.id, a.name]));
  const now = new Date();
  return (rows ?? []).map((r) => assetFromRow(r, names, now));
}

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

export const listNotifications = cache(async (): Promise<NotificationItem[]> => listNotificationsWith(await createClient()));

export async function listNotificationsWith(supabase: Db, opts: { unreadOnly?: boolean; limit?: number } = {}): Promise<NotificationItem[]> {
  let q = supabase.from("notifications").select("id, kind, body, read_at, created_at, assets(code)");
  if (opts.unreadOnly) q = q.is("read_at", null);
  const { data } = await q.order("created_at", { ascending: false }).limit(opts.limit ?? 12);
  return (data ?? []).map((n) => ({
    id: n.id,
    kind: KIND_LABEL[n.kind] ?? n.kind,
    text: n.body,
    href: n.assets?.code ? `/assets/${n.assets.code}` : null,
    read: !!n.read_at,
    createdAt: n.created_at,
  }));
}
