"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Check, Pencil, Repeat2, X } from "lucide-react";
import { Person } from "@/components/kit";
import { useCurrentUser } from "@/components/user-context";
import { decidePitfall, withdrawPitfall, type PitfallResult } from "@/lib/actions/pitfalls";

export type PitfallRow = {
  id: string;
  title: string;
  guidance: string;
  example: string | null;
  status: "pending" | "active" | "rejected" | "retired";
  proposedBy: string;
  proposedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  note: string | null;
  seen: number;
  itemCode: string;
  itemTitle: string;
  source: { code: string; title: string } | null;
};

type Tab = "pending" | "active" | "closed";
const fmt = (ts: string) => new Date(ts).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export function PitfallsView({ rows, canApprove }: { rows: PitfallRow[]; canApprove: boolean }) {
  const [tab, setTab] = useState<Tab>(rows.some((r) => r.status === "pending") ? "pending" : "active");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const run = (action: () => Promise<PitfallResult>) =>
    startTransition(async () => {
      const r = await action();
      setError(r.ok ? null : r.error);
    });

  const lists: Record<Tab, PitfallRow[]> = {
    pending: rows.filter((r) => r.status === "pending"),
    // Most-seen first: the order the AI gets them in.
    active: rows.filter((r) => r.status === "active").sort((a, b) => b.seen - a.seen),
    closed: rows.filter((r) => r.status === "rejected" || r.status === "retired"),
  };
  const list = lists[tab];

  return (
    <div className="pitfalls">
      <div className="page-head">
        <div>
          <h1>Common pitfalls</h1>
          <p className="muted" style={{ marginTop: 4 }}>
            Mistakes reviewers keep catching. Approved pitfalls are shown to submitters as tips, and the AI pre-check looks for them.
          </p>
        </div>
      </div>

      <div className="tabs" role="tablist" style={{ marginBottom: 16 }}>
        {(
          [
            ["pending", "Pending approval"],
            ["active", "Active"],
            ["closed", "Rejected & retired"],
          ] as [Tab, string][]
        ).map(([k, label]) => (
          <button key={k} type="button" role="tab" className="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {label} <span className="n">{lists[k].length}</span>
          </button>
        ))}
      </div>

      {error && (
        <div className="banner fail" role="alert" style={{ marginBottom: 12 }}>
          {error}
        </div>
      )}

      {list.length === 0 ? (
        <p className="muted card" style={{ padding: 24, textAlign: "center" }}>
          {tab === "pending" ? "Nothing waiting for approval." : tab === "active" ? "No active pitfalls yet. Reviewers propose them from failed checklist items." : "None."}
        </p>
      ) : (
        <ul className="pitfall-cards">
          {list.map((p) => (
            <PitfallCard key={p.id} p={p} canApprove={canApprove} busy={pending} run={run} />
          ))}
        </ul>
      )}
    </div>
  );
}

function PitfallCard({ p, canApprove, busy, run }: { p: PitfallRow; canApprove: boolean; busy: boolean; run: (a: () => Promise<PitfallResult>) => void }) {
  const me = useCurrentUser();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(p.title);
  const [guidance, setGuidance] = useState(p.guidance);
  const [example, setExample] = useState(p.example ?? "");
  const [note, setNote] = useState("");
  const own = p.proposedBy === me.id;
  const edits = editing ? { title, guidance, example, note } : { note };
  const valid = title.trim().length >= 3 && guidance.trim().length >= 10;

  return (
    <li className="card pitfall-card">
      <div className="pitfall-card-head">
        <span className="code">{p.itemCode}</span>
        <span className="muted small">{p.itemTitle}</span>
        <span className="spacer" />
        <span className="small muted row" style={{ gap: 4 }} title="Times reviewers recorded it">
          <Repeat2 size={12} aria-hidden /> Seen {p.seen}×
        </span>
      </div>

      {editing ? (
        <div className="pitfall-form" style={{ marginTop: 8 }}>
          <label className="field">
            <span className="field-label">Title</span>
            <input className="input" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">What to look for</span>
            <textarea className="textarea" value={guidance} maxLength={600} onChange={(e) => setGuidance(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Example wording (optional)</span>
            <input className="input" value={example} maxLength={400} onChange={(e) => setExample(e.target.value)} />
          </label>
        </div>
      ) : (
        <>
          <h3 style={{ margin: "6px 0 4px" }}>{p.title}</h3>
          <p>{p.guidance}</p>
          {p.example && <blockquote className="pitfall-example">“{p.example}”</blockquote>}
        </>
      )}

      <div className="small muted pitfall-meta">
        Proposed by <Person userId={p.proposedBy} /> on {fmt(p.proposedAt)}
        {p.source && (
          <>
            , from{" "}
            <Link href={`/assets/${p.source.code}`} className="link">
              {p.source.code}
            </Link>
          </>
        )}
        .
        {p.decidedBy && p.decidedAt && (
          <>
            {" "}
            {p.status === "active" ? "Approved" : p.status === "rejected" ? "Rejected" : "Retired"} by <Person userId={p.decidedBy} /> on {fmt(p.decidedAt)}.
          </>
        )}
        {p.note && <> “{p.note}”</>}
      </div>

      {canApprove && (p.status === "pending" || p.status === "active") && (
        <div className="pitfall-actions">
          {p.status === "pending" && (
            <input className="input sm" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Decision note" />
          )}
          {editing ? (
            <>
              {p.status === "active" && (
                <button type="button" className="btn sm primary" disabled={busy || !valid} onClick={() => run(async () => { const r = await decidePitfall(p.id, "edit", edits); if (r.ok) setEditing(false); return r; })}>
                  Save
                </button>
              )}
              <button type="button" className="btn sm ghost" onClick={() => (setEditing(false), setTitle(p.title), setGuidance(p.guidance), setExample(p.example ?? ""))}>
                Cancel edit
              </button>
            </>
          ) : (
            <button type="button" className="btn sm ghost" onClick={() => setEditing(true)}>
              <Pencil size={12} /> Edit wording
            </button>
          )}
          <span className="spacer" />
          {p.status === "pending" ? (
            own ? (
              <span className="small muted">You proposed this, so another principal or admin decides.</span>
            ) : (
              <>
                <button type="button" className="btn sm" disabled={busy} onClick={() => run(() => decidePitfall(p.id, "rejected", edits))}>
                  <X size={12} /> Reject
                </button>
                <button type="button" className="btn sm primary" disabled={busy || !valid} onClick={() => run(() => decidePitfall(p.id, "active", edits))}>
                  <Check size={12} /> Approve
                </button>
              </>
            )
          ) : (
            !editing && (
              <button type="button" className="btn sm" disabled={busy} onClick={() => run(() => decidePitfall(p.id, "retired"))}>
                Retire
              </button>
            )
          )}
        </div>
      )}

      {own && p.status === "pending" && (
        <div className="pitfall-actions">
          <span className="small muted">{canApprove ? "Your proposal." : "Waiting for a principal or admin."}</span>
          <span className="spacer" />
          <button type="button" className="btn sm ghost" disabled={busy} onClick={() => run(() => withdrawPitfall(p.id))}>
            Withdraw
          </button>
        </div>
      )}
    </li>
  );
}
