"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

/** Mark one notification (or all of the user's, when id is omitted) as read. RLS limits this to your own. */
export async function markNotificationsRead(id?: string) {
  const supabase = await createClient();
  let q = supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  if (id) q = q.eq("id", id);
  const { error } = await q;
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
}
