"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";
import { isNotificationKind, type NotificationKind } from "@/lib/notifications";

/** Mark one notification (or all of the user's, when id is omitted) as read. RLS limits this to your own. */
export async function markNotificationsRead(id?: string) {
  const supabase = await createClient();
  let q = supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  if (id) q = q.eq("id", id);
  const { error } = await q;
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
}

/** Turn one kind of notification email on or off for yourself (your own preferences row; RLS). */
export async function setEmailEnabled(kind: NotificationKind, enabled: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isNotificationKind(kind)) return { ok: false, error: "Unknown notification." };
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const me = claims?.claims?.sub;
  if (!me) return { ok: false, error: "Your session has expired. Sign in again." };
  const { data: row } = await supabase.from("user_preferences").select("email_muted").eq("user_id", me).maybeSingle();
  const muted = new Set<string>(row?.email_muted ?? []);
  if (enabled) muted.delete(kind);
  else muted.add(kind);
  const { error } = await supabase
    .from("user_preferences")
    .upsert({ user_id: me, email_muted: [...muted] as Database["public"]["Enums"]["notification_kind"][], updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
