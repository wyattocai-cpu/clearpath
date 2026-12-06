import { createClient } from "@/lib/supabase/server";

/** CSV export of one asset's audit trail. RLS limits rows to roles holding audit.export. */
export async function GET(_req: Request, ctx: RouteContext<"/api/audit/[assetId]">) {
  const { assetId } = await ctx.params;
  const code = assetId.toUpperCase();
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) return new Response("Sign in first.", { status: 401 });

  const { data: asset } = await supabase.from("assets").select("id").eq("code", code).maybeSingle();
  if (!asset) return new Response("Not found.", { status: 404 });

  const { data: rows, error } = await supabase
    .from("audit_events")
    .select("id, created_at, action, target, before, after, actor_roles, profiles(full_name, email), asset_versions(version)")
    .eq("asset_id", asset.id)
    .order("id");
  if (error) return new Response(error.message, { status: 500 });
  if (!rows?.length) return new Response("You don’t have access to this audit trail, or it is empty.", { status: 403 });

  const esc = (v: unknown) => {
    const s = v == null ? "" : typeof v === "string" ? v : JSON.stringify(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ["id", "timestamp_utc", "actor", "actor_email", "actor_roles", "action", "target", "version", "before", "after"];
  const lines = rows.map((r) =>
    [r.id, r.created_at, r.profiles?.full_name ?? "system", r.profiles?.email ?? "", (r.actor_roles ?? []).join(" "), r.action, r.target, r.asset_versions?.version, r.before, r.after]
      .map(esc)
      .join(","),
  );
  return new Response([header.join(","), ...lines].join("\n") + "\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${code}-audit-trail.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
