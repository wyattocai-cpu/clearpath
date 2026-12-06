import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Check, LogOut, Minus } from "lucide-react";
import { Avatar, Pill } from "@/components/kit";
import { getSessionUser } from "@/lib/auth/session";
import { signOut } from "@/lib/auth/actions";
import { listAssets, listPermissions } from "@/lib/data/queries";
import { createClient } from "@/lib/supabase/server";
import { BOARD_STAGES, PERM_GROUPS, ROLES, type PermState, roleName } from "@/lib/domain";

export const metadata: Metadata = { title: "Profile · Clearpath" };

const STATE: Record<PermState, string> = { on: "Allowed", own: "Own or assigned only", off: "Not allowed" };

export default async function ProfilePage() {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/profile");
  const supabase = await createClient();
  const [{ data: profile }, assets, permissions] = await Promise.all([
    supabase.from("profiles").select("created_at, last_active_at, affiliates(name)").eq("id", user.id).single(),
    listAssets(),
    listPermissions(),
  ]);
  const owned = assets.filter((a) => a.ownerId === user.id);
  const assigned = assets.filter((a) => a.assigneeId === user.id && BOARD_STAGES.includes(a.stage));
  const approved = assets.filter((a) => a.approvedBy === user.id);
  const date = (ts?: string | null) => (ts ? new Date(ts).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—");

  return (
    <div className="profile">
      <div className="page-head">
        <h1>Profile</h1>
      </div>

      <section className="card profile-card">
        <Avatar name={user.name} lg />
        <div style={{ minWidth: 0 }}>
          <h2>{user.name}</h2>
          <div className="muted">{user.email}</div>
          <div className="row" style={{ marginTop: 8, flexWrap: "wrap" }}>
            {user.roles.map((r) => (
              <Pill key={r} tone="accent">
                {roleName(r)}
              </Pill>
            ))}
            {profile?.affiliates?.name && <Pill tone="plain">{profile.affiliates.name}</Pill>}
          </div>
        </div>
        <dl className="profile-facts">
          <div>
            <dt className="field-label">Member since</dt>
            <dd>{date(profile?.created_at)}</dd>
          </div>
          <div>
            <dt className="field-label">Last active</dt>
            <dd>{date(profile?.last_active_at)}</dd>
          </div>
        </dl>
        <form action={signOut} className="profile-signout">
          <button type="submit" className="btn">
            <LogOut size={14} /> Sign out
          </button>
        </form>
      </section>

      <div className="profile-stats">
        <Link className="tile" href="/library?q=owner:me">
          <span className="section-label">Assets I own</span>
          <span className="value">{owned.length}</span>
        </Link>
        <Link className="tile" href="/?q=assignee:me">
          <span className="section-label">Assigned to me</span>
          <span className="value">{assigned.length}</span>
        </Link>
        <Link className="tile" href="/library?q=approver:me">
          <span className="section-label">I signed off</span>
          <span className="value">{approved.length}</span>
        </Link>
      </div>

      <section className="card">
        <div className="row" style={{ marginBottom: 4 }}>
          <h3>My permissions</h3>
          <span className="small muted">
            From your role{user.roles.length > 1 ? "s" : ""}: {user.roles.map((r) => ROLES.find((x) => x.key === r)?.name).join(", ")}. Only admins can change these.
          </span>
        </div>
        {PERM_GROUPS.map((g) => (
          <div key={g} className="profile-perm-group">
            <div className="section-label">{g}</div>
            <ul>
              {permissions.filter((p) => p.group === g).map((p) => {
                const st = STATE[user.perms[p.key] ?? "off"];
                return (
                  <li key={p.key} className={user.perms[p.key] && user.perms[p.key] !== "off" ? "" : "muted"}>
                    <span>{p.name}</span>
                    <code className="muted small">{p.key}</code>
                    <span className={`perm-state ${user.perms[p.key] ?? "off"}`} title={st}>
                      {user.perms[p.key] === "on" ? (
                        <Check size={15} strokeWidth={2.5} aria-label={st} />
                      ) : user.perms[p.key] === "own" ? (
                        <span className="small">Own only</span>
                      ) : (
                        <Minus size={15} aria-label={st} />
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </section>
    </div>
  );
}
