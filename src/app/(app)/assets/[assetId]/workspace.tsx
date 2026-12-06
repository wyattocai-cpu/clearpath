"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AlertTriangle, Download, Info, Lock, Minus, Plus, Upload } from "lucide-react";
import { Avatar, Badge, Person, Pill, RiskPill, StagePill } from "@/components/kit";
import { useCurrentUser, useDirectory } from "@/components/user-context";
import {
  type Asset,
  type CheckResult,
  type Comment,
  type Stage,
  COMMENTS,
  DISCLOSURES_BY_PRODUCT,
  STAGES,
  auditFor,
  checklistFor,
  initialResults,
  roleName,
  versionsFor,
} from "@/lib/mock-data";

type Tab = "checklist" | "comments" | "history" | "disclosures" | "audit";

const STAGE_ORDER: Stage[] = STAGES.map((s) => s.key);

export function Workspace({ asset }: { asset: Asset }) {
  const currentUser = useCurrentUser();
  const dir = useDirectory();
  const [stage, setStage] = useState<Stage>(asset.stage);
  const [assigneeId, setAssigneeId] = useState(asset.assigneeId);
  const [results, setResults] = useState<Record<string, CheckResult>>(() => initialResults(asset));
  const [notes, setNotes] = useState<Record<string, string>>(() =>
    Object.fromEntries(COMMENTS.filter((c) => c.code).map((c) => [c.code!, c.body])),
  );
  const [comments, setComments] = useState<Comment[]>(() => {
    const codes = new Set(checklistFor(asset.product, asset.channel, !!asset.affiliate).flatMap((g) => g.items.map((i) => i.code)));
    return COMMENTS.filter((c) => !c.code || codes.has(c.code));
  });
  const [tab, setTab] = useState<Tab>("checklist");
  const [version, setVersion] = useState(asset.version);
  const [compare, setCompare] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [activePin, setActivePin] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const groups = useMemo(() => checklistFor(asset.product, asset.channel, !!asset.affiliate), [asset]);
  const items = groups.flatMap((g) => g.items);
  const passed = items.filter((i) => results[i.code] === "pass" || results[i.code] === "na").length;
  const failed = items.filter((i) => results[i.code] === "fail").length;
  const openBlockers = items.filter((i) => i.blocker && results[i.code] !== "pass").length;

  const readOnly = stage === "locked" || stage === "published" || stage === "expired" || version !== asset.version;
  const isAssignee = assigneeId === currentUser.id;
  const allowed = (perm: string) => {
    const s = currentUser.can(perm);
    return s === "on" || (s === "own" && isAssignee);
  };
  const canCheck = !readOnly && allowed("checklist.complete");
  const inReview = ["triage", "checklist", "principal", "escalation"].includes(stage);

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  };

  const setResult = (code: string, r: CheckResult) => {
    setResults((prev) => ({ ...prev, [code]: prev[code] === r ? "pending" : r }));
  };

  const approveLabel = currentUser.role === "PRN" ? "Final sign-off" : currentUser.role === "BRD" ? "Brand approve" : "Approve";
  const approveBlockedReason =
    openBlockers > 0 ? `${openBlockers} blocker${openBlockers > 1 ? "s" : ""} still open` : failed > 0 ? `${failed} item${failed > 1 ? "s" : ""} failing` : undefined;

  const advance = () => {
    const next: Stage = stage === "principal" ? "locked" : "principal";
    setStage(next);
    flash(next === "locked" ? "Signed off. Asset locked and audit record saved." : "Approved. Sent to principal sign-off.");
  };

  const versions = versionsFor(asset);

  return (
    <div className="ws">
      {/* 1. Header */}
      <header className="ws-head">
        <div className="ws-title">
          <div className="small muted mono">
            {asset.product.toUpperCase()} · {asset.channel.toUpperCase()} · {asset.id}
          </div>
          <div className="ws-title-row">
            <h1>{asset.name}</h1>
            <Badge>v{asset.version}</Badge>
            <StagePill stage={stage} />
            <RiskPill risk={asset.risk} />
          </div>
        </div>
        <div className="ws-assignee">
          <span className="label">Assignee</span>
          {currentUser.can("review.triage") !== "off" && !readOnly ? (
            <select className="select" value={assigneeId ?? ""} onChange={(e) => setAssigneeId(e.target.value || null)} aria-label="Reassign">
              <option value="">Unassigned</option>
              {dir.list.filter((u) => u.active && u.roles.some((r) => ["REV", "LEG", "PRN"].includes(r))).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          ) : (
            <Person userId={assigneeId} />
          )}
        </div>
        <div className="ws-actions">
          {readOnly && stage === "locked" && allowed("asset.publish") && (
            <button type="button" className="btn primary" onClick={() => (setStage("published"), flash("Published."))}>
              Publish
            </button>
          )}
          {readOnly && (stage === "published" || stage === "locked") && allowed("asset.pull") && (
            <button type="button" className="btn danger" onClick={() => (setStage("expired"), flash("Asset pulled."))}>
              Pull asset
            </button>
          )}
          {!readOnly && inReview && (
            <>
              {allowed("review.escalate") && stage !== "escalation" && (
                <button type="button" className="btn" onClick={() => (setStage("escalation"), flash("Escalated to Legal."))}>
                  Escalate
                </button>
              )}
              {allowed("review.request_changes") && (
                <button type="button" className="btn" onClick={() => (setStage("revisions"), flash("Changes requested. Submitter notified."))}>
                  Request changes
                </button>
              )}
              {(allowed("checklist.complete") || allowed("review.approve_final")) && (
                <span title={approveBlockedReason}>
                  <button type="button" className="btn primary" disabled={!!approveBlockedReason} onClick={advance}>
                    {approveLabel}
                  </button>
                </span>
              )}
            </>
          )}
          {stage === "revisions" && (
            <Link href={`/submit?asset=${asset.id}`} className="btn primary">
              <Upload size={14} /> Upload new version
            </Link>
          )}
        </div>
      </header>

      {/* Status banners */}
      {(stage === "locked" || stage === "published") && (
        <div className="banner info">
          <Lock size={14} />
          <span>
            Locked by <strong>{dir.get(asset.assigneeId)?.name ?? "the principal"}</strong>. This version is read-only; changes create a new version.
          </span>
        </div>
      )}
      {stage === "escalation" && (
        <div className="banner warn">
          <AlertTriangle size={14} />
          <span>
            <strong>Escalated to Legal:</strong> “Prequalify in 2 minutes” may imply a commitment to lend. Awaiting R. Okafor.
          </span>
        </div>
      )}
      {stage === "expired" && (
        <div className="banner fail">
          <AlertTriangle size={14} />
          <span>This asset was pulled. It must not be used in market.</span>
        </div>
      )}
      {version !== asset.version && (
        <div className="banner info">
          <Info size={14} />
          <span>
            Viewing v{version}, an earlier version. Read-only.{" "}
            <button type="button" className="link" onClick={() => setVersion(asset.version)}>
              Back to v{asset.version}
            </button>
          </span>
        </div>
      )}

      {/* 2. Stage bar */}
      <ol className="stages card" aria-label="Workflow stage">
        {STAGES.map((s) => {
          const cur = STAGE_ORDER.indexOf(stage === "expired" ? "published" : stage);
          const idx = STAGE_ORDER.indexOf(s.key);
          const skipped = asset.skipped?.includes(s.key) && idx < cur;
          const cls = skipped ? "skipped" : idx < cur ? "done" : idx === cur ? "current" : "";
          return (
            <li key={s.key} className={cls} aria-current={idx === cur ? "step" : undefined}>
              {s.label}
            </li>
          );
        })}
      </ol>

      {/* Split */}
      <div className="ws-split">
        {/* 3. Viewer */}
        <section className="card flush ws-viewer" aria-label="Asset viewer">
          <div className="ws-toolbar">
            <select className="select" style={{ width: 220 }} value={version} onChange={(e) => setVersion(Number(e.target.value))} aria-label="Version">
              {versions.map((v) => (
                <option key={v.version} value={v.version}>
                  v{v.version} · {v.date} · {v.by}
                </option>
              ))}
            </select>
            <div className="segmented" role="group" aria-label="Compare">
              <button type="button" aria-pressed={!compare} onClick={() => setCompare(false)}>
                Single
              </button>
              <button type="button" aria-pressed={compare} onClick={() => setCompare(true)} disabled={asset.version < 2}>
                Compare v{Math.max(1, version - 1)}
              </button>
            </div>
            <div className="ws-zoom">
              <button type="button" className="icon-btn" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(50, z - 10))}>
                <Minus size={13} />
              </button>
              <span className="tnum" style={{ width: 40, textAlign: "center" }}>
                {zoom}%
              </span>
              <button type="button" className="icon-btn" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(200, z + 10))}>
                <Plus size={13} />
              </button>
              <button type="button" className="btn sm" onClick={() => setZoom(compare ? 60 : 100)}>
                Fit
              </button>
            </div>
          </div>
          <div className="ws-canvas">
            <div className={`ws-creatives ${compare ? "compare" : ""}`} style={{ zoom: zoom / 100 }}>
              {compare && <Creative asset={asset} version={version - 1} label={`v${version - 1}`} pins={[]} />}
              <Creative
                asset={asset}
                version={version}
                label={compare ? `v${version}` : undefined}
                pins={comments.filter((c) => c.pin && !c.resolved)}
                activePin={activePin}
                onPin={(p) => {
                  setActivePin(p);
                  setTab("comments");
                }}
              />
            </div>
          </div>
        </section>

        {/* 4. Review panel */}
        <section className="card flush ws-panel" aria-label="Review panel">
          <div className="tabs ws-tabs" role="tablist">
            {(
              [
                ["checklist", "Checklist", `${passed}/${items.length}`],
                ["comments", "Comments", String(comments.filter((c) => !c.resolved).length)],
                ["history", "History", String(asset.version)],
                ["disclosures", "Disclosures", ""],
                ["audit", "Audit trail", ""],
              ] as [Tab, string, string][]
            ).map(([k, label, n]) => (
              <button key={k} type="button" role="tab" className="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
                {label} {n && <span className="n">{n}</span>}
              </button>
            ))}
          </div>
          <div className="ws-panel-body">
            {tab === "checklist" && (
              <>
                <div className="ws-progress">
                  <div className="row">
                    <span className="strong tnum">
                      {passed} of {items.length}
                    </span>
                    <span className="muted">
                      · {openBlockers} blocker{openBlockers === 1 ? "" : "s"} open · {failed} failing
                    </span>
                  </div>
                  <div className="progress" aria-hidden>
                    <span className="p-pass" style={{ width: `${(passed / items.length) * 100}%` }} />
                    <span className="p-fail" style={{ width: `${(failed / items.length) * 100}%` }} />
                  </div>
                  {!canCheck && !readOnly && (
                    <p className="hint">Only the assigned reviewer can complete checklist items.</p>
                  )}
                </div>
                {groups.map((g) => {
                  const done = g.items.filter((i) => results[i.code] === "pass" || results[i.code] === "na").length;
                  return (
                    <div key={g.regulation} className="check-group">
                      <div className="check-group-head">
                        <h3>{g.regulation}</h3>
                        <span className="small muted">{g.name}</span>
                        <span className="count tnum">
                          {done} / {g.items.length}
                        </span>
                      </div>
                      <ul>
                        {g.items.map((it) => {
                          const r = results[it.code] ?? "pending";
                          const pin = comments.find((c) => c.code === it.code)?.pin;
                          return (
                            <li key={it.code} className={`check-item ${r}`}>
                              <div className="result-btns" role="group" aria-label={`Result for ${it.code}`}>
                                <button type="button" className="r-pass" aria-pressed={r === "pass"} disabled={!canCheck} onClick={() => setResult(it.code, "pass")} aria-label="Pass">
                                  ✓
                                </button>
                                <button type="button" className="r-fail" aria-pressed={r === "fail"} disabled={!canCheck} onClick={() => setResult(it.code, "fail")} aria-label="Fail">
                                  ✗
                                </button>
                                <button type="button" className="r-na" aria-pressed={r === "na"} disabled={!canCheck} onClick={() => setResult(it.code, "na")} aria-label="Not applicable">
                                  –
                                </button>
                              </div>
                              <div>
                                <div className="title-row">
                                  <span className="title">{it.title}</span>
                                  <span className="code">{it.code}</span>
                                  {it.blocker && <span className="tag blocker">Blocker</span>}
                                  {it.auto && <span className="tag">Auto-checked</span>}
                                </div>
                                <p className="guidance">{it.guidance}</p>
                                {r === "fail" && (
                                  <FailNote
                                    value={notes[it.code] ?? ""}
                                    readOnly={!canCheck}
                                    pin={pin}
                                    onPin={() => pin && setActivePin(pin)}
                                    onSave={(text) => {
                                      setNotes((n) => ({ ...n, [it.code]: text }));
                                      if (!comments.some((c) => c.code === it.code)) {
                                        setComments((cs) => [
                                          { id: `c-${it.code}`, authorId: currentUser.id, when: "Just now", code: it.code, body: text },
                                          ...cs,
                                        ]);
                                      }
                                    }}
                                  />
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })}
              </>
            )}
            {tab === "comments" && <CommentsTab comments={comments} setComments={setComments} activePin={activePin} setActivePin={setActivePin} />}
            {tab === "history" && (
              <ul className="events">
                {versions.map((v) => (
                  <li key={v.version}>
                    <time>{v.date}</time>
                    <div>
                      <div className="row">
                        <Badge>v{v.version}</Badge>
                        <Pill tone={v.tone}>{v.outcome}</Pill>
                      </div>
                      <div style={{ marginTop: 4 }}>
                        <span className="actor">{v.by}</span> <span className="role">· {v.summary}</span>
                      </div>
                      <button type="button" className="link small" onClick={() => setVersion(v.version)}>
                        View this version
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {tab === "disclosures" && (
              <ul className="disc-list">
                {DISCLOSURES_BY_PRODUCT[asset.product].map((d) => (
                  <li key={d.kind}>
                    <div className="row">
                      <span className="strong">{d.kind}</span>
                      <span className="small muted">· {d.placement}</span>
                      <span style={{ marginLeft: "auto" }}>
                        <Pill tone={d.present ? "pass" : "fail"}>{d.present ? "Present" : "Missing"}</Pill>
                      </span>
                    </div>
                    <p className="small muted">{d.text}</p>
                  </li>
                ))}
              </ul>
            )}
            {tab === "audit" && (
              <>
                <div className="row" style={{ marginBottom: 8 }}>
                  <span className="small muted">System-written, append-only. Newest first.</span>
                  {currentUser.can("audit.export") !== "off" && (
                    <button type="button" className="btn sm" style={{ marginLeft: "auto" }} onClick={() => flash("Audit trail exported (CSV).")}>
                      <Download size={12} /> Export
                    </button>
                  )}
                </div>
                <ul className="events">
                  {auditFor(asset).map((e, i) => {
                    const u = dir.get(e.actorId);
                    return (
                      <li key={i}>
                        <time>{e.at}</time>
                        <div>
                          <span className="actor">{u?.name}</span> <span className="role">({u ? roleName(u.roles[0]) : ""})</span>
                          <div className="row" style={{ marginTop: 2 }}>
                            <code>{e.action}</code>
                            {e.code && <code className="muted">{e.code}</code>}
                            {e.version && <Badge>v{e.version}</Badge>}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        </section>
      </div>

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}

function FailNote({ value, readOnly, pin, onPin, onSave }: { value: string; readOnly: boolean; pin?: number; onPin: () => void; onSave: (t: string) => void }) {
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(!value);
  if (!editing || readOnly) {
    return (
      <div className="note">
        {value || <span className="muted">No note yet.</span>}{" "}
        {pin && (
          <button type="button" className="link" onClick={onPin}>
            See pin {pin}
          </button>
        )}
        {!readOnly && (
          <button type="button" className="link" style={{ marginLeft: 8 }} onClick={() => setEditing(true)}>
            Edit
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="note">
      <textarea className="textarea" placeholder="Why does this fail? This becomes a comment linked to the item." value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus />
      <div className="row" style={{ marginTop: 6 }}>
        <button
          type="button"
          className="btn sm primary"
          disabled={!draft.trim()}
          onClick={() => {
            onSave(draft.trim());
            setEditing(false);
          }}
        >
          Save note
        </button>
      </div>
    </div>
  );
}

function CommentsTab({
  comments,
  setComments,
  activePin,
  setActivePin,
}: {
  comments: Comment[];
  setComments: (fn: (c: Comment[]) => Comment[]) => void;
  activePin: number | null;
  setActivePin: (p: number | null) => void;
}) {
  const currentUser = useCurrentUser();
  const dir = useDirectory();
  const [filter, setFilter] = useState<"open" | "resolved" | "all">("open");
  const [draft, setDraft] = useState("");
  const list = comments.filter((c) => (filter === "all" ? true : filter === "open" ? !c.resolved : c.resolved));
  return (
    <>
      <div className="row" style={{ marginBottom: 4 }}>
        <div className="segmented" role="group" aria-label="Filter comments">
          {(["open", "resolved", "all"] as const).map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f[0].toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>
      </div>
      <ul>
        {list.map((c) => {
          const u = dir.get(c.authorId);
          return (
            <li key={c.id}>
              <div className={`comment ${c.resolved ? "resolved" : ""} ${activePin && c.pin === activePin ? "active" : ""}`}>
                <Avatar name={u?.name} />
                <div>
                  <div className="head">
                    <span className="strong">{u?.name}</span>
                    <span className="when">{c.when}</span>
                    {c.code && <Pill tone="fail">{c.code}</Pill>}
                    {c.pin && (
                      <button type="button" className="link small" onClick={() => setActivePin(c.pin!)}>
                        Pin {c.pin}
                      </button>
                    )}
                    <button
                      type="button"
                      className="link small"
                      style={{ marginLeft: "auto" }}
                      onClick={() => setComments((cs) => cs.map((x) => (x.id === c.id ? { ...x, resolved: !x.resolved } : x)))}
                    >
                      {c.resolved ? "Reopen" : "Resolve"}
                    </button>
                  </div>
                  <p className="body">{c.body}</p>
                </div>
              </div>
              {c.replies?.map((r, i) => {
                const ru = dir.get(r.authorId);
                return (
                  <div key={i} className="comment reply">
                    <Avatar name={ru?.name} />
                    <div>
                      <div className="head">
                        <span className="strong">{ru?.name}</span>
                        <span className="when">{r.when}</span>
                      </div>
                      <p className="body">{r.body}</p>
                    </div>
                  </div>
                );
              })}
            </li>
          );
        })}
        {list.length === 0 && <p className="muted" style={{ padding: "16px 0" }}>No {filter} comments.</p>}
      </ul>
      <form
        className="ws-compose"
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.trim()) return;
          setComments((cs) => [...cs, { id: `c-${Date.now()}`, authorId: currentUser.id, when: "Just now", body: draft.trim() }]);
          setDraft("");
          setFilter("open");
        }}
      >
        <textarea className="textarea" placeholder="Add a comment… use @ to mention" value={draft} onChange={(e) => setDraft(e.target.value)} />
        <button type="submit" className="btn sm primary" disabled={!draft.trim()}>
          Comment
        </button>
      </form>
    </>
  );
}

/** Stand-in for the real asset render (image / PDF / sandboxed HTML email). */
function Creative({
  asset,
  version,
  label,
  pins,
  activePin,
  onPin,
}: {
  asset: Asset;
  version: number;
  label?: string;
  pins: Comment[];
  activePin?: number | null;
  onPin?: (p: number) => void;
}) {
  const old = version < asset.version;
  const disclosures = DISCLOSURES_BY_PRODUCT[asset.product];
  return (
    <div className="creative-wrap">
      {label && <div className="label" style={{ marginBottom: 6 }}>{label}</div>}
      <div className="creative">
        <div className="cr-brand">Clearpath</div>
        <div className="cr-hero">
          <div className="cr-headline">{old ? asset.headline : heroCopy(asset)}</div>
          <div className="cr-cta">{asset.product === "Mortgage prequal" ? "Check your options" : "See if you’re pre-qualified"}</div>
        </div>
        <div className="cr-stats">
          {statsFor(asset).map(([v, l]) => (
            <div key={l}>
              <div className="cr-stat">{v}</div>
              <div className="cr-stat-l">{l}</div>
            </div>
          ))}
        </div>
        <div className="cr-body">
          <p>Hi Jordan,</p>
          <p>
            {asset.product === "Credit card"
              ? "Move your balances to Clearpath Rewards and pay no interest on transfers for 15 months. Plus, earn 1.5% cash back on every purchase."
              : asset.product === "Personal loan"
                ? "Combine high-interest balances into one fixed monthly payment. Checking your rate takes two minutes and won’t affect your credit score."
                : "Find out how much home you could afford in California. Prequalification takes about two minutes."}
          </p>
        </div>
        <div className="cr-foot">
          {disclosures.map((d) => (
            <p key={d.kind} className={!d.present && !old ? "cr-missing" : undefined}>
              {d.present || old ? d.text : `[Missing: ${d.kind}]`}
            </p>
          ))}
          <p>Clearpath Financial · 100 Market St, San Francisco, CA 94105 · Unsubscribe</p>
        </div>
        {pins.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`pin ${activePin === c.pin ? "active" : ""}`}
            style={c.pin === 1 ? { top: "16%", left: "70%" } : { bottom: "4%", left: "58%" }}
            onClick={() => onPin?.(c.pin!)}
            aria-label={`Comment pin ${c.pin}: ${c.code ?? ""}`}
          >
            {c.pin}
          </button>
        ))}
      </div>
    </div>
  );
}

function heroCopy(a: Asset): string {
  if (a.id === "AST-2041") return "0% intro APR on balance transfers for 15 months";
  return a.headline;
}

function statsFor(a: Asset): [string, string][] {
  if (a.product === "Credit card") return [["0%", "Intro APR"], ["$0", "Annual fee"], ["1.5%", "Cash back"]];
  if (a.product === "Personal loan") return [["8.99%", "APR from"], ["$50k", "Borrow up to"], ["2 min", "To check rate"]];
  return [["2 min", "To prequalify"], ["No", "Credit impact"], ["CA", "Licensed"]];
}
