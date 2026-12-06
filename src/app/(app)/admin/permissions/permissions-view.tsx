"use client";

import { Fragment, useState, useTransition } from "react";
import { Check, Info, Lock, Minus, Plus, Search } from "lucide-react";
import { Avatar, Pill } from "@/components/kit";
import { savePermissions, setUserActive } from "@/lib/actions/admin";
import type { DirectoryUser } from "@/lib/data/queries";
import { PERM_GROUPS, ROLES, type PermState, type Permission, type RoleKey, roleName } from "@/lib/domain";

const NEXT: Record<PermState, PermState> = { off: "on", on: "own", own: "off" };
const STATE_LABEL: Record<PermState, string> = { on: "Allowed", own: "Own / assigned only", off: "Not allowed" };
/** What the database enforces regardless of the matrix (triggers and policies in the core schema). */
const SYSTEM_RULES = [
  "Publishing requires a locked asset with final sign-off.",
  "Separation of duties: nobody reviews or approves an asset they submitted.",
  "Locked versions are read-only; changes create a new version.",
  "The audit trail is append-only and written by the system.",
  "Every permission change is itself recorded in the audit trail.",
];

export type Matrix = Record<string, Record<RoleKey, PermState>>;

export function PermissionsView({
  permissions: PERMISSIONS,
  matrix: saved,
  locked: LOCKED_CELLS,
  lastChanged,
  users,
  isAdmin,
}: {
  permissions: Permission[];
  matrix: Matrix;
  locked: Record<string, string>;
  lastChanged: string | null;
  users: DirectoryUser[];
  isAdmin: boolean;
}) {
  const [tab, setTab] = useState<"matrix" | "users">("matrix");
  const [draft, setDraft] = useState<Matrix>(saved);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const changes = PERMISSIONS.flatMap((p) =>
    ROLES.filter((r) => draft[p.key][r.key] !== saved[p.key][r.key]).map((r) => ({
      perm: p,
      role: r,
      from: saved[p.key][r.key],
      to: draft[p.key][r.key],
    })),
  );

  const cycle = (perm: string, role: RoleKey) => {
    if (!isAdmin || LOCKED_CELLS[`${perm}:${role}`]) return;
    setDraft((d) => ({ ...d, [perm]: { ...d[perm], [role]: NEXT[d[perm][role]] } }));
  };

  const userCount = (role: RoleKey) => users.filter((u) => u.roles.includes(role)).length;

  return (
    <div className="perm">
      <div className="page-head">
        <h1>Permissions</h1>
        {lastChanged && <span className="meta">Last changed by {lastChanged}</span>}
        {tab === "matrix" && isAdmin && (
          <div className="actions">
            <button type="button" className="btn" disabled={!changes.length} onClick={() => setDraft(saved)}>
              Discard
            </button>
            <button type="button" className="btn primary" disabled={!changes.length} onClick={() => setConfirming(true)}>
              Save changes ({changes.length})
            </button>
          </div>
        )}
      </div>

      {!isAdmin && (
        <div className="banner info" style={{ marginBottom: 16 }}>
          <Info size={14} />
          <span>Only admins can change permissions or users. You’re seeing them read-only.</span>
        </div>
      )}
      {error && (
        <div className="banner fail" role="alert" style={{ marginBottom: 16 }}>
          <span>{error}</span>
        </div>
      )}

      <div className="tabs" role="tablist" style={{ marginBottom: 16 }}>
        <button type="button" role="tab" className="tab" aria-selected={tab === "matrix"} onClick={() => setTab("matrix")}>
          Roles &amp; permissions
        </button>
        <button type="button" role="tab" className="tab" aria-selected={tab === "users"} onClick={() => setTab("users")}>
          Users <span className="n">{users.length}</span>
        </button>
      </div>

      {tab === "matrix" ? (
        <>
          <div className="card flush perm-card">
            <div className="perm-legend">
              <span className="row"><span className="perm-cell on"><Check size={13} strokeWidth={2.5} /></span> Allowed</span>
              <span className="row"><span className="perm-cell own" /> Own / assigned only</span>
              <span className="row"><span className="perm-cell">–</span> Not allowed</span>
              <span className="row"><span className="perm-cell changed" /> Unsaved change</span>
              <span className="row"><span className="perm-cell locked" /> Fixed by a rule</span>
              {isAdmin && <span className="muted" style={{ marginLeft: "auto" }}>Click a cell to change it</span>}
            </div>
            <div className="perm-scroll">
              <table className="perm-table">
                <thead>
                  <tr>
                    <th className="perm-rowhead">Permission</th>
                    {ROLES.map((r) => (
                      <th key={r.key}>
                        {r.short}
                        <div className="perm-users">
                          {userCount(r.key)} user{userCount(r.key) === 1 ? "" : "s"}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {PERM_GROUPS.map((g) => (
                    <Fragment key={g}>
                      <tr className="perm-group">
                        <td colSpan={ROLES.length + 1} className="section-label">
                          {g}
                        </td>
                      </tr>
                      {PERMISSIONS.filter((p) => p.group === g).map((p) => (
                        <tr key={p.key} className="perm-row">
                          <td className="perm-rowhead">
                            <div className="strong">{p.name}</div>
                            <code className="muted">{p.key}</code>
                          </td>
                          {ROLES.map((r) => {
                            const state = draft[p.key][r.key];
                            const lock = LOCKED_CELLS[`${p.key}:${r.key}`];
                            const changed = state !== saved[p.key][r.key];
                            return (
                              <td key={r.key}>
                                <button
                                  type="button"
                                  className={`perm-cell ${state === "off" ? "" : state} ${changed ? "changed" : ""} ${lock ? "locked" : ""}`}
                                  title={lock ? `Fixed: ${lock}` : isAdmin ? `${STATE_LABEL[state]}. Click to change.` : STATE_LABEL[state]}
                                  aria-label={`${p.name}, ${r.name}: ${STATE_LABEL[state]}${lock ? " (fixed by a rule)" : ""}`}
                                  aria-disabled={!!lock || !isAdmin}
                                  disabled={!isAdmin}
                                  onClick={() => cycle(p.key, r.key)}
                                >
                                  {state === "on" ? <Check size={13} strokeWidth={2.5} aria-hidden /> : state === "off" ? <Minus size={13} strokeWidth={2.5} aria-hidden /> : null}
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <section className="card perm-rules">
            <div className="row" style={{ marginBottom: 8 }}>
              <Lock size={14} className="muted" />
              <h3>Fixed rules</h3>
              <span className="small muted">Enforced by the system, not editable</span>
            </div>
            <ul>
              {SYSTEM_RULES.map((r) => (
                <li key={r}>{r}</li>
              ))}
              {[...new Set(Object.values(LOCKED_CELLS))].map((reason) => (
                <li key={reason}>{reason}.</li>
              ))}
            </ul>
          </section>
        </>
      ) : (
        <UsersTab users={users} isAdmin={isAdmin} onError={setError} />
      )}

      {confirming && (
        <>
          <div className="scrim" style={{ inset: 0 }} onClick={() => setConfirming(false)} />
          <div className="card perm-confirm" role="dialog" aria-modal="true" aria-label="Confirm permission changes">
            <h2>Save {changes.length} permission change{changes.length === 1 ? "" : "s"}?</h2>
            <p className="muted" style={{ margin: "6px 0 12px" }}>
              Each change is written to the audit trail as <code>permission.granted</code> or <code>permission.revoked</code>.
            </p>
            <ul className="perm-change-list">
              {changes.map((c) => (
                <li key={`${c.perm.key}-${c.role.key}`}>
                  <strong>{c.role.short}</strong> · {c.perm.name} <code className="muted">{c.perm.key}</code>
                  <div className="small">
                    {STATE_LABEL[c.from]} → <strong>{STATE_LABEL[c.to]}</strong>
                  </div>
                </li>
              ))}
            </ul>
            <div className="row" style={{ justifyContent: "flex-end", marginTop: 16 }}>
              <button type="button" className="btn" onClick={() => setConfirming(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    const r = await savePermissions(changes.map((c) => ({ perm: c.perm.key, role: c.role.key, to: c.to })));
                    setConfirming(false);
                    setError(r.ok ? null : r.error);
                  })
                }
              >
                {pending ? "Saving…" : "Save changes"}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function UsersTab({ users, isAdmin, onError }: { users: DirectoryUser[]; isAdmin: boolean; onError: (e: string | null) => void }) {
  const [q, setQ] = useState("");
  const [pending, startTransition] = useTransition();
  const [role, setRole] = useState<RoleKey | "">("");
  const list = users.filter(
    (u) => (!q || `${u.name} ${u.email}`.toLowerCase().includes(q.toLowerCase())) && (!role || u.roles.includes(role)),
  );
  return (
    <>
      <div className="row" style={{ marginBottom: 12, flexWrap: "wrap" }}>
        <div className="input-search" style={{ width: 280 }}>
          <Search size={14} />
          <input className="input" placeholder="Search users…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search users" />
        </div>
        <select className="select" style={{ width: 180 }} value={role} onChange={(e) => setRole(e.target.value as RoleKey | "")} aria-label="Filter by role">
          <option value="">All roles</option>
          {ROLES.map((r) => (
            <option key={r.key} value={r.key}>
              {r.name}
            </option>
          ))}
        </select>
        {isAdmin && (
          <button type="button" className="btn primary" style={{ marginLeft: "auto" }} disabled title="Inviting users isn’t set up yet">
            <Plus size={14} /> Invite user
          </button>
        )}
      </div>
      <div className="card flush" style={{ overflowX: "auto" }}>
        <table className="table">
          <thead>
            <tr>
              <th>Name</th>
              <th className="hide-narrow">Email</th>
              <th>Role(s)</th>
              <th className="hide-narrow">Last active</th>
              <th>Active</th>
            </tr>
          </thead>
          <tbody>
            {list.map((u) => (
              <tr key={u.id}>
                <td>
                  <span className="person">
                    <Avatar name={u.name} />
                    <span className="strong">{u.name}</span>
                  </span>
                </td>
                <td className="hide-narrow muted">{u.email}</td>
                <td>
                  <span className="row">
                    {u.roles.map((r) => (
                      <Pill key={r} tone="accent">
                        {roleName(r)}
                      </Pill>
                    ))}
                  </span>
                </td>
                <td className="hide-narrow">
                  {u.lastActive ? new Date(u.lastActive).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "—"}
                </td>
                <td>
                  <button
                    type="button"
                    className="toggle"
                    role="switch"
                    aria-checked={u.active}
                    aria-label={`${u.name} active`}
                    disabled={!isAdmin || pending}
                    onClick={() =>
                      startTransition(async () => {
                        const r = await setUserActive(u.id, !u.active);
                        onError(r.ok ? null : r.error);
                      })
                    }
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
