"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/** Allow or deny an AI app's request to connect; Supabase returns where to send the browser next. */
export async function decide(formData: FormData) {
  const id = String(formData.get("authorization_id") ?? "");
  const allow = formData.get("decision") === "allow";
  const supabase = await createClient();
  const { data, error } = allow
    ? await supabase.auth.oauth.approveAuthorization(id, { skipBrowserRedirect: true })
    : await supabase.auth.oauth.denyAuthorization(id, { skipBrowserRedirect: true });
  if (error || !data?.redirect_url) redirect(`/oauth/consent?authorization_id=${encodeURIComponent(id)}&failed=1`);
  redirect(data.redirect_url);
}
