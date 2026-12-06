"use client";

import { Fragment, useState } from "react";
import { Lock, Plus, Search } from "lucide-react";
import { Avatar, Pill } from "@/components/kit";
import {
  FIXED_RULES,
  LOCKED_CELLS,
  MATRIX,
  PERMISSIONS,
  ROLES,
  USERS,
  type PermState,
  type RoleKey,
  type User,
  roleName,
} from "@/lib/mock-data";

const NEXT: Record<PermState, PermState> = { off: "on", on: "own", own: "off" };
const STATE_LABEL: Record<PermState, string> = { on: "Allowed", own: "Own / assigned only", off: "Not allowed" };
const GROUPS = ["Assets", "Review", "Audit & admin"] as const;

type Matrix = Record<string, Record<RoleKey, PermState>>;

export function PermissionsView() {
  const [tab, setTab] = useState<"matrix" | "users">("matrix");
  const [saved, setSaved] = useState<Matrix>(MATRIX);
  const [draft, setDraft] = useState<Matrix>(MATRIX);
  const [confirming, setConfirming] = useState(false);
  const [lastChanged, setLastChanged] = useState("Jules Ortiz · 2 Dec");
  const [users, setUsers] = useState<User[]>(USERS);

  const changes = PERMISSIONS.flatMap((p) =>
    ROLES.filter((r) => draft[p.key][r.key] !== saved[p.key][r.key]).map((r) => ({
      perm: p,
      role: r,
      from: saved[p.key][r.key],
      to: draft[p.key][r.key],
    })),
  );

  const cycle = (perm: string, role: RoleKey) => {
    if (LOCKED_CELLS[`${perm}:${role}`]) return;
    setDraft((d) => ({ ...d, [perm]: { ...d[perm], [role]: NEXT[d[perm][role]] } }));
  };

  const userCount = (role: RoleKey) => users.filter((u) => u.roles.includes(role)).length;

  return (
    <div className="perm">
      <div className="page-head">
        <h1>Permissions</h1>
        <span className="meta">Last changed by {lastChanged}</span>
        {tab === "matrix" && (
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
              <span className="row"><span className="perm-cell on">✓</span> Allowed</span>
              <span className="row"><span className="perm-cell own" /> Own / assigned only</span>
              <span className="row"><span className="perm-cell">–</span> Not allowed</span>
              <span className="row"><span className="perm-cell changed" /> Unsaved change</span>
              <span className="row"><span className="perm-cell locked" /> Fixed by a rule</span>
              <span className="muted" style={{ marginLeft: "auto" }}>Click a cell to change it</span>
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
                  {GROUPS.map((g) => (
                    <Fragment key={g}>
                      <tr className="perm-group">
                        <td colSpan={ROLES.length + 1} className="label">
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
                                  title={lock ? `Fixed: ${lock}` : `${STATE_LABEL[state]}. Click to change.`}
                                  aria-label={`${p.name}, ${r.name}: ${STATE_LABEL[state]}${lock ? " (fixed by a rule)" : ""}`}
                                  aria-disabled={!!lock}
                                  onClick={() => cycle(p.key, r.key)}
                                >
                                  {state === "on" ? "✓" : state === "off" ? "–" : ""}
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
              {FIXED_RULES.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </section>
        </>
      ) : (
        <UsersTab users={users} setUsers={setUsers} />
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
                onClick={() => {
                  setSaved(draft);
                  setLastChanged("Marcus Lee · just now");
                  setConfirming(false);
                }}
              >
                Save changes
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function UsersTab({ users, setUsers }: { users: User[]; setUsers: (fn: (u: User[]) => User[]) => void }) {
  const [q, setQ] = useState("");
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
        <button type="button" className="btn primary" style={{ marginLeft: "auto" }}>
          <Plus size={14} /> Invite user
        </button>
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
                <td className="hide-narrow">{u.lastActive}</td>
                <td>
                  <button
                    type="button"
                    className="toggle"
                    role="switch"
                    aria-checked={u.active}
                    aria-label={`${u.name} active`}
                    onClick={() => setUsers((us) => us.map((x) => (x.id === u.id ? { ...x, active: !x.active } : x)))}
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
