"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { AlertTriangle, BellRing, Check, CheckCheck, ChevronDown, ChevronUp, Download, Eye, EyeOff, History, Info, ListChecks, Lock, MessageSquare, MessageSquarePlus, Minus, Plus, Repeat2, RotateCcw, ScrollText, ShieldCheck, Sparkles, Upload, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { MentionTextarea } from "@/components/mention-textarea";
import { PersonPicker } from "@/components/person-picker";
import { Avatar, Badge, DueTag, MentionText, NudgeMark, Person, Pill, RiskPill, StagePill } from "@/components/kit";
import { useCurrentUser, useDirectory } from "@/components/user-context";
import { useRecentAssets } from "@/components/shell/open-asset";
import { type ActionResult, type Move, addComment, brandApprove, moveReview, nudgeReview, restoreVersion, setCheckResult, setCommentResolved, updateTriage } from "@/lib/actions/review";
import type { AssetDetail, ChecklistItem, CommentItem } from "@/lib/data/detail";
import { markPitfallSeen, proposePitfall } from "@/lib/actions/pitfalls";
import { type CheckResult, type Risk, type Stage, STAGE_HELP, STAGES, formatAge, isStuck, isSubmitterOnly, riskTone, roleName } from "@/lib/domain";
import { waitingOnReviewers, whereIs } from "@/lib/where";
import { type Area, Markup } from "./markup";
import { useChecklist } from "./use-checklist";

type Tab = "checklist" | "comments" | "history" | "disclosures" | "audit";

const STAGE_ORDER: Stage[] = STAGES.map((s) => s.key);
const RISKS: Risk[] = ["High", "Standard", "Low"];

export function Workspace({ detail }: { detail: AssetDetail }) {
  const { asset, review, checklist, comments, versions, disclosures, audit, everVisited } = detail;
  const me = useCurrentUser();
  const dir = useDirectory();
  const [pending, startTransition] = useTransition();
  const isOwnerView = asset.ownerId === me.id && isSubmitterOnly(me.roles);
  /** Submitters land on what the reviewer said; reviewers on the checklist. */
  const [tab, setTab] = useState<Tab>(() => (isOwnerView && comments.some((c) => !c.resolved) ? "comments" : "checklist"));
  const justSubmitted = useSearchParams().get("submitted") === "1";
  const [version, setVersion] = useState(asset.version);
  /** AI notes on checklist items start collapsed; this expands them all. */
  const [aiAll, setAiAll] = useState(false);
  /** Version shown beside the selected one; null = single view. */
  const [compareWith, setCompareWith] = useState<number | null>(null);
  const compare = compareWith !== null && compareWith !== version;
  const [zoom, setZoom] = useState(100);
  const [activePin, setActivePin] = useState<number | null>(null);
  /** The comment tool: drag over the asset to highlight an area and comment on it. */
  const [drawing, setDrawing] = useState(false);
  /** Comments drawn on the asset can cover what they point at, so anyone can hide them. */
  const [showMarkup, setShowMarkup] = useState(true);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(
    justSubmitted ? { text: `Submitted v${asset.version} for review. You’ll be notified when reviewers respond.` } : null,
  );
  const [now] = useState(() => Date.now());
  const [asking, setAsking] = useState<"escalate" | "request_changes" | null>(null);
  const [confirmingSignoff, setConfirmingSignoff] = useState(false);
  const [, rememberAsset] = useRecentAssets();
  // Remember this asset so the Workspace nav item reopens it.
  useEffect(() => {
    rememberAsset(asset.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset.id]);

  const flash = (text: string, error = false) => {
    setToast({ text, error });
    window.setTimeout(() => setToast(null), error ? 5000 : 2600);
  };

  const stage = asset.stage;
  // People who can hold a review: active reviewers, legal, principals and brand, never the submitter.
  const reviewers = dir.list.filter((u) => u.active && u.id !== review.submittedBy && u.roles.some((r) => ["REV", "LEG", "PRN", "BRD"].includes(r)));
  const canTakeIt = reviewers.some((u) => u.id === me.id);
  // Results change on screen at once and save in the background (see useChecklist).
  const sheet = useChecklist(
    checklist.flatMap((g) => g.items),
    (message) => flash(message, true),
  );
  const liveChecklist = checklist.map((g) => ({
    ...g,
    // A carried-over result stops being "from v1" the moment the reviewer changes it.
    items: g.items.map((i) => {
      const result = sheet.resultOf(i);
      return { ...i, result, carriedFrom: result === i.result ? i.carriedFrom : null };
    }),
  }));
  const items = liveChecklist.flatMap((g) => g.items);
  const passed = items.filter((i) => i.result === "pass" || i.result === "na").length;
  const failed = items.filter((i) => i.result === "fail").length;
  const unchecked = items.filter((i) => i.result === "pending").length;
  const carried = items.filter((i) => i.carriedFrom != null);
  const carriedFails = carried.filter((i) => i.result === "fail").length;
  const openComments = comments.filter((c) => !c.resolved).length;
  // Submitters see what to fix first: failing checks pulled into their own group at the top.
  const checklistGroups =
    isOwnerView && failed > 0
      ? [
          { regulation: "To fix", name: "Failing checks, with your reviewer’s notes", items: items.filter((i) => i.result === "fail"), toFix: true },
          ...liveChecklist.map((g) => ({ ...g, items: g.items.filter((i) => i.result !== "fail"), toFix: false })).filter((g) => g.items.length),
        ]
      : liveChecklist.map((g) => ({ ...g, toFix: false }));

  const viewingOld = version !== asset.version;
  const closed = stage === "locked" || stage === "published" || stage === "expired" || stage === "withdrawn";
  const isAssignee = asset.assigneeId === me.id;
  const isOwner = asset.ownerId === me.id;
  /** UI hint only: the database re-checks every action. */
  const allowed = (perm: string) => {
    const s = me.can(perm);
    return s === "on" || (s === "own" && (isAssignee || isOwner));
  };
  /** Separation of duties: nobody reviews, triages or approves their own submission (the database enforces it too). */
  const ownWork = isOwner || review.submittedBy === me.id;
  /** Review decisions: the permission, and not your own work. */
  const mayReview = (perm: string) => !ownWork && allowed(perm);
  const reviewing = ["checklist", "principal", "escalation"].includes(stage);
  const canCheck = !closed && !viewingOld && reviewing && mayReview("checklist.complete");
  const canTriage = !closed && !ownWork && me.can("review.triage") !== "off";
  const canRestore = isOwner && me.can("asset.submit") !== "off" && stage !== "withdrawn";
  const versionId = (n: number) => versions.find((v) => v.version === n)?.id;
  const canAnnotate = allowed("comment.create") && !viewingOld;
  const pins = comments.filter((c) => c.pin && !c.resolved && c.version === version);
  /** Point at a comment on the asset (showing the markup if it was hidden). */
  const showPin = (p: number | null) => {
    setActivePin(p);
    if (p) setShowMarkup(true);
  };
  const startDrawing = () => {
    setShowMarkup(true);
    setDrawing(true);
  };
  const postArea = (area: Area, body: string) => {
    setDrawing(false);
    setTab("comments");
    run(() => addComment({ assetId: asset.dbId!, versionId: asset.versionId!, body, anchor: area }), "Comment posted on the asset.");
  };
  // Esc leaves the comment tool.
  useEffect(() => {
    if (!drawing) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawing(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawing]);
  const restore = (n: number) => {
    const id = versionId(n);
    if (!id || !window.confirm(`Restore v${n}? It is submitted again as v${asset.version + 1} and goes back through review.`)) return;
    run(() => restoreVersion(id), `v${n} restored as v${asset.version + 1}. It starts a new review.`);
    setVersion(asset.version + 1);
  };
  /** Revisions and Escalation only appear on the stage bar if this asset ever went through them. */
  const shownStages = STAGES.filter((s) => (s.key !== "revisions" && s.key !== "escalation") || s.key === stage || everVisited.includes(s.key));

  /** Run a server action; show the database's message if it refuses. */
  const run = (action: () => Promise<ActionResult>, success?: string) =>
    startTransition(async () => {
      const r = await action();
      if (!r.ok) flash(r.error, true);
      else if (success) flash(success);
    });

  // Unsaved checklist clicks go first, so the database judges what's on screen.
  const move = (m: Move, success: string, reason?: string) =>
    run(async () => {
      await sheet.flush();
      return moveReview(review.id, m, { reason });
    }, success);
  /** The common pick-up: assign yourself and go straight to checklist review. */
  const takeAndStart = () =>
    run(async () => {
      const assigned = await updateTriage(review.id, { assigneeId: me.id });
      return assigned.ok ? moveReview(review.id, "send_to_review") : assigned;
    }, "Assigned to you. Review started.");

  const blockedReason =
    // Mirrors the database: every item answered (pass or n/a), none failing.
    failed > 0 ? `${failed} item${failed > 1 ? "s" : ""} failing` : unchecked > 0 ? `${unchecked} item${unchecked > 1 ? "s" : ""} not checked yet` : undefined;

  /* ---- header actions for this stage and user ---- */
  const actions: React.ReactNode[] = [];
  if (!viewingOld) {
    // Submitted is where a review is picked up: assign, set risk and due date, comment, then start.
    if (stage === "submitted" && canTriage) {
      if (!asset.assigneeId && canTakeIt)
        actions.push(
          <button key="s" type="button" className="btn primary" onClick={takeAndStart} data-tip="Makes you the reviewer and moves it to checklist review">
            Assign to me and start review
          </button>,
        );
      else
        actions.push(
          <span key="s" title={asset.assigneeId ? undefined : "Assign a reviewer first"}>
            <button type="button" className="btn primary" disabled={!asset.assigneeId} onClick={() => move("send_to_review", asset.assigneeId === me.id ? "Review started." : "Sent to checklist review.")}>
              {asset.assigneeId === me.id ? "Start review" : "Send to checklist review"}
            </button>
          </span>,
        );
    }
    if (stage === "escalation" && mayReview("review.resolve_escalation"))
      actions.push(
        <button key="r" type="button" className="btn primary" onClick={() => move("resolve_escalation", "Escalation resolved. Sent back to the reviewer.")}>
          Resolve escalation
        </button>,
      );
    if (reviewing && stage !== "escalation" && mayReview("review.escalate"))
      actions.push(<button key="e" type="button" className="btn" onClick={() => setAsking("escalate")}>Escalate</button>);
    if (reviewing && mayReview("review.request_changes"))
      actions.push(
        <button key="c" type="button" className="btn" onClick={() => setAsking("request_changes")}>
          Request changes
        </button>,
      );
    if ((stage === "checklist" || stage === "principal") && mayReview("review.approve_brand") && !review.brandApprovedBy)
      actions.push(<button key="b" type="button" className="btn" onClick={() => run(() => brandApprove(review.id), "Brand approval recorded.")}>Brand approve</button>);
    if (stage === "checklist" && mayReview("checklist.complete"))
      actions.push(
        <span key="a" title={blockedReason}>
          <button type="button" className="btn primary" disabled={!!blockedReason} onClick={() => move("approve", "Approved. Sent to principal sign-off.")}>
            Approve
          </button>
        </span>,
      );
    if (stage === "principal" && mayReview("review.approve_final"))
      actions.push(
        <span key="f" title={blockedReason}>
          <button type="button" className="btn primary" disabled={!!blockedReason} onClick={() => setConfirmingSignoff(true)} data-tip="Locks this version. You’ll be asked to confirm.">
            Final sign-off
          </button>
        </span>,
      );
    if (stage === "locked" && allowed("asset.publish"))
      actions.push(<button key="p" type="button" className="btn primary" onClick={() => move("publish", "Published.")}>Publish</button>);
    if ((stage === "locked" || stage === "published") && allowed("asset.pull"))
      actions.push(<button key="x" type="button" className="btn danger" onClick={() => move("pull", "Asset pulled from market.")}>Pull asset</button>);
    if (!closed && isOwner && me.can("asset.withdraw") !== "off")
      actions.push(<button key="w" type="button" className="btn ghost" onClick={() => move("withdraw", "Submission withdrawn.")}>Withdraw</button>);
    // Someone with review permissions looking at their own submission: say why the review actions are missing.
    if (ownWork && !isSubmitterOnly(me.roles) && !closed && (me.can("review.triage") !== "off" || me.can("checklist.complete") !== "off"))
      actions.push(
        <span key="own" className="small muted" data-tip="Separation of duties: someone else reviews, triages and approves it.">
          You submitted this
        </span>,
      );
    if (stage === "revisions" && allowed("asset.submit") && !isOwnerView)
      actions.push(
        <Link key="u" href={`/submit?asset=${asset.id}`} className="btn primary">
          <Upload size={14} /> Upload new version
        </Link>,
      );
  }

  return (
    <div className="ws" aria-busy={pending}>
      {/* 1. Header */}
      <header className="ws-head">
        <div className="ws-title">
          <div className="small muted">
            {asset.product}, {asset.channel} <span className="mono">{asset.id}</span>
          </div>
          <div className="ws-title-row">
            <h1>{asset.name}</h1>
            <Badge>v{asset.version}</Badge>
            {/* A banner below already names these stages; don't say it twice. */}
            {!(["locked", "published", "escalation", "expired", "withdrawn"].includes(stage) || (stage === "revisions" && !isOwnerView)) && <StagePill stage={stage} />}
            {canTriage ? (
              <select
                className="select ws-risk"
                value={asset.risk}
                onChange={(e) => run(() => updateTriage(review.id, { risk: e.target.value.toLowerCase() as "high" | "standard" | "low" }), "Risk tier updated.")}
                aria-label="Risk tier"
                data-tone={riskTone(asset.risk)}
              >
                {RISKS.map((r) => (
                  <option key={r} value={r}>
                    {r} risk
                  </option>
                ))}
              </select>
            ) : (
              <RiskPill risk={asset.risk} />
            )}
            {review.brandApprovedBy && <Pill tone="pass">Brand approved</Pill>}
            {!closed && <DueTag iso={asset.dueISO} />}
          </div>
        </div>
        <div className="ws-assignee">
          <span className="field-label">Assignee</span>
          {canTriage ? (
            <PersonPicker
              label="Assignee"
              value={asset.assigneeId}
              people={reviewers}
              meId={me.id}
              canTakeIt={canTakeIt}
              disabled={pending}
              onChange={(id, toMe) => run(() => updateTriage(review.id, { assigneeId: id }), toMe ? "Assigned to you." : id ? "Reassigned." : "Unassigned.")}
            />
          ) : (
            <Person userId={asset.assigneeId} />
          )}
        </div>
        {canTriage && (
          <label className="ws-assignee">
            <span className="field-label">Due</span>
            <input
              type="date"
              className="input ws-due"
              value={asset.dueISO ?? ""}
              onChange={(e) => run(() => updateTriage(review.id, { dueDate: e.target.value || null }), e.target.value ? "Due date updated." : "Due date cleared.")}
              aria-label="Due date"
            />
          </label>
        )}
        <div className="ws-actions">{actions}</div>
      </header>

      {isOwnerView && (
        <OwnerStatus
          detail={detail}
          openComments={openComments}
          failed={failed}
          nudgedRecently={!!asset.nudgedAt && new Date(asset.nudgedAt).getTime() > now - 24 * 3_600_000}
          pending={pending}
          onNudge={() => run(() => nudgeReview(review.id), "Nudged. The reviewer holding it has been notified.")}
          onShow={(t) => setTab(t)}
        />
      )}

      {/* Status banners */}
      {(stage === "locked" || stage === "published") && (
        <div className="banner info">
          <Lock size={14} />
          <span>
            <strong>{stage === "published" ? "Published." : "Locked."}</strong> Signed off by <strong>{dir.get(review.finalSignoffBy)?.name ?? "the principal"}</strong>
            {review.finalSignoffAt && ` on ${new Date(review.finalSignoffAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`}. This
            version is read-only; changes create a new version.
          </span>
        </div>
      )}
      {stage === "escalation" && (
        <div className="banner warn">
          <AlertTriangle size={14} />
          <span>
            <strong>Escalated to Legal:</strong> {review.escalationReason ?? "No reason given."}
          </span>
        </div>
      )}
      {stage === "revisions" && !isOwnerView && (
        <div className="banner warn">
          <AlertTriangle size={14} />
          <span>
            <strong>Changes requested</strong>{review.revisionBy ? ` by ${dir.get(review.revisionBy)?.name ?? "a reviewer"}` : ""}: {failed} failing item{failed === 1 ? "" : "s"} and{" "}
            {openComments} open comment{openComments === 1 ? "" : "s"}. The submitter uploads a new version to continue.
            {review.revisionNote && <span className="revision-note">“{review.revisionNote}”</span>}
          </span>
        </div>
      )}
      {stage === "expired" && (
        <div className="banner fail">
          <AlertTriangle size={14} />
          <span><strong>Expired.</strong> This asset was pulled and must not be used in market.</span>
        </div>
      )}
      {stage === "withdrawn" && (
        <div className="banner info">
          <Info size={14} />
          <span><strong>Withdrawn</strong> by its submitter.</span>
        </div>
      )}
      {viewingOld && (
        <div className="banner info">
          <Info size={14} />
          <span>
            Viewing v{version}, an earlier version. Read-only.{" "}
            <button type="button" className="link" onClick={() => setVersion(asset.version)}>
              Back to v{asset.version}
            </button>
            {canRestore && (
              <>
                {" or "}
                <button type="button" className="link" onClick={() => restore(version)}>
                  Restore this version
                </button>
              </>
            )}
          </span>
        </div>
      )}

      {/* 2. Stage bar */}
      <ol className="stages card" aria-label="Workflow stage">
        {shownStages.map((s) => {
          const cur = STAGE_ORDER.indexOf(stage === "expired" ? "published" : stage === "withdrawn" ? "submitted" : stage);
          const idx = STAGE_ORDER.indexOf(s.key);
          const skipped = asset.skipped?.includes(s.key) && idx < cur;
          const cls = skipped ? "skipped" : idx < cur ? "done" : idx === cur ? "current" : "";
          return (
            <li key={s.key} className={cls} aria-current={idx === cur ? "step" : undefined} data-tip={STAGE_HELP[s.key]} tabIndex={0}>
              {s.label}
            </li>
          );
        })}
      </ol>

      <div className="ws-split">
        {/* 3. Viewer */}
        <section className="card flush ws-viewer" aria-label="Asset viewer">
          <div className="ws-toolbar">
            <select className="select" style={{ width: 240 }} value={version} onChange={(e) => setVersion(Number(e.target.value))} aria-label="Version">
              {versions.map((v) => (
                <option key={v.version} value={v.version}>
                  v{v.version}, {v.date}, {dir.get(v.byId)?.name ?? "unknown"}
                </option>
              ))}
            </select>
            <div className="segmented" role="group" aria-label="Compare">
              <button type="button" aria-pressed={!compare} onClick={() => setCompareWith(null)}>
                Single
              </button>
              <button
                type="button"
                aria-pressed={compare}
                disabled={versions.length < 2}
                onClick={() => setCompareWith(versions.find((v) => v.version < version)?.version ?? versions.find((v) => v.version !== version)!.version)}
              >
                Compare
              </button>
            </div>
            {compare && (
              <select className="select" style={{ width: 150 }} value={compareWith!} onChange={(e) => setCompareWith(Number(e.target.value))} aria-label="Compare with version">
                {versions
                  .filter((v) => v.version !== version)
                  .map((v) => (
                    <option key={v.version} value={v.version}>
                      with v{v.version}, {v.date}
                    </option>
                  ))}
              </select>
            )}
            {canAnnotate && (
              <button
                type="button"
                className="btn sm"
                aria-pressed={drawing}
                onClick={() => (drawing ? setDrawing(false) : startDrawing())}
                title="Highlight an area of the asset and comment on it"
              >
                <MessageSquarePlus size={13} /> Comment on asset
              </button>
            )}
            {pins.length > 0 && (
              <button
                type="button"
                className="btn sm ghost"
                onClick={() => setShowMarkup((v) => !v)}
                title={showMarkup ? "Hide comments drawn on the asset to see what's underneath" : "Show comments on the asset"}
              >
                {showMarkup ? <EyeOff size={13} /> : <Eye size={13} />} {showMarkup ? "Hide comments" : `Show comments (${pins.length})`}
              </button>
            )}
            {drawing && <span className="small muted">Drag over the asset to highlight an area, or click a spot. Esc to cancel.</span>}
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
              {compare && <Creative detail={detail} version={compareWith!} label={`v${compareWith}`} />}
              <Creative
                detail={detail}
                version={version}
                label={compare ? `v${version}` : undefined}
                overlay={
                  <Markup
                    pins={pins}
                    visible={showMarkup}
                    activePin={activePin}
                    onPin={(p) => {
                      setActivePin(p);
                      setTab("comments");
                    }}
                    drawing={drawing && canAnnotate}
                    pending={pending}
                    onPost={postArea}
                    onCancel={() => setDrawing(false)}
                  />
                }
              />
            </div>
          </div>
        </section>

        {/* 4. Review panel */}
        <section className="card flush ws-panel" aria-label="Review panel">
          <div className="tabs ws-tabs" role="tablist">
            {(
              [
                ["checklist", "Checklist", `${passed}/${items.length}`, ListChecks],
                ["comments", "Comments", String(openComments), MessageSquare],
                ["history", "History", String(versions.length), History],
                ["disclosures", "Disclosures", "", ShieldCheck],
                ["audit", "Audit trail", "", ScrollText],
              ] as [Tab, string, string, typeof ListChecks][]
            )
              .filter(([k]) => !(audit === null && k === "audit"))
              .map(([k, label, n, Icon]) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  className="tab ws-icon-tab"
                  aria-selected={tab === k}
                  aria-label={n ? `${label} (${n})` : label}
                  title={label}
                  onClick={() => setTab(k)}
                >
                  <Icon size={16} aria-hidden />
                  {n && <span className="n">{n}</span>}
                </button>
              ))}
          </div>
          <div className="ws-panel-body">
            {tab === "checklist" && (
              <>
                {carried.length > 0 && !isOwnerView && (
                  <p className="carried-note">
                    {carried.length} result{carried.length === 1 ? "" : "s"} carried over from v{carried[0].carriedFrom}.{" "}
                    {carriedFails > 0
                      ? `Check the ${carriedFails === 1 ? "failed item" : `${carriedFails} failed items`} against v${asset.version}, then the rest.`
                      : `Confirm they still hold for v${asset.version}.`}
                  </p>
                )}
                <div className="ws-progress">
                  <div className="row">
                    <span className="strong tnum">
                      {passed} of {items.length} passed
                    </span>
                    <span className="muted">
                      {unchecked} to check, {failed} failing
                    </span>
                    {canCheck && (
                      <button
                        type="button"
                        className="btn sm ghost ws-checkall"
                        onClick={() =>
                          unchecked > 0
                            ? // Check all: every unchecked item passes; failures and n/a stay.
                              sheet.set(items.filter((i) => i.result === "pending").map((i) => ({ id: i.id, result: "pass" as const })), { now: true })
                            : // Uncheck all: passes and n/a go back to unchecked; failures stay.
                              sheet.set(items.filter((i) => i.result === "pass" || i.result === "na").map((i) => ({ id: i.id, result: "pending" as const })), { now: true })
                        }
                        disabled={unchecked === 0 && passed === 0}
                        data-tip={unchecked > 0 ? "Pass every unchecked item. Failures and not-applicable items stay as they are." : "Set passed and not-applicable items back to unchecked. Failures stay."}
                      >
                        {unchecked > 0 ? (
                          <>
                            <CheckCheck size={13} aria-hidden /> Check all
                          </>
                        ) : (
                          <>
                            <RotateCcw size={12} aria-hidden /> Uncheck all
                          </>
                        )}
                      </button>
                    )}
                  </div>
                  <div className="progress" aria-hidden>
                    <span className="p-pass" style={{ width: `${(passed / Math.max(1, items.length)) * 100}%` }} />
                    <span className="p-fail" style={{ width: `${(failed / Math.max(1, items.length)) * 100}%` }} />
                  </div>
                  {review.precheck && (() => {
                    const all = items.filter((i) => i.ai);
                    const flagged = all.filter((i) => i.ai?.verdict === "flagged");
                    const overridden = flagged.filter((i) => i.ai?.override);
                    return (
                      <p className="hint ai-summary">
                        <Sparkles size={12} aria-hidden />
                        <span>
                        {review.precheck.status === "done"
                          ? flagged.length
                            ? `AI pre-check flagged ${flagged.length} of ${all.length}; the submitter overrode ${overridden.length}. AI notes are hints: check every item yourself.`
                            : `AI pre-check found nothing to flag in ${all.length} items. AI notes are hints: check every item yourself.`
                          : review.precheck.status === "skipped"
                            ? `AI pre-check skipped: ${review.precheck.reason ?? "not applicable"}`
                            : `AI pre-check didn’t run: ${review.precheck.reason ?? "unknown error"}`}
                        </span>
                        {all.length > 0 && (
                          <button type="button" className="btn ghost sm" onClick={() => setAiAll(!aiAll)}>
                            {aiAll ? "Collapse AI notes" : "Expand AI notes"}
                          </button>
                        )}
                      </p>
                    );
                  })()}
                  {!canCheck && !closed && (
                    <p className="hint">
                      {isOwnerView
                        ? failed
                          ? "Your reviewer marked the items below as failing. Their notes say what to change."
                          : "Your reviewer works through this checklist. You’ll see each result here as they go."
                        : review.submittedBy === me.id
                        ? "You submitted this asset, so you can’t review it."
                        : !reviewing
                          ? "Checklist items are completed during checklist review."
                          : "Only the assigned reviewer can complete checklist items."}
                    </p>
                  )}
                </div>
                {checklistGroups.map((g) => (
                  <div key={g.regulation} className={`check-group ${g.toFix ? "to-fix" : ""}`}>
                    <div className="check-group-head">
                      <h3>{g.regulation}</h3>
                      <span className="small muted">{g.name}</span>
                      <span className="count tnum">
                        {g.items.filter((i) => i.result === "pass" || i.result === "na").length} / {g.items.length}
                      </span>
                    </div>
                    <ul>
                      {g.items.map((it) => (
                        <CheckRow
                          aiOpen={aiAll}
                          key={it.id}
                          item={it}
                          editable={canCheck}
                          pin={comments.find((c) => c.checklistItemId === it.id)?.pin ?? null}
                          onPin={showPin}
                          onSet={(r, note) =>
                            r === "fail" ? run(() => sheet.markFailed(it.id, () => setCheckResult(it.id, "fail", note))) : sheet.set([{ id: it.id, result: r }])
                          }
                          canPropose={allowed("pitfall.propose")}
                          onPitfall={run}
                        />
                      ))}
                    </ul>
                  </div>
                ))}
              </>
            )}
            {tab === "comments" && (
              <CommentsTab
                comments={comments}
                activePin={activePin}
                setActivePin={showPin}
                canComment={allowed("comment.create")}
                onMark={canAnnotate ? startDrawing : undefined}
                onResolve={(c) => run(() => setCommentResolved(c.id, !c.resolved))}
                onPost={(body) => run(() => addComment({ assetId: asset.dbId!, versionId: asset.versionId!, body }), "Comment posted.")}
                pending={pending}
              />
            )}
            {tab === "history" && (
              <ul className="events ws-history">
                {versions.map((v) => (
                  <li key={v.version} className={v.version === version ? "viewing" : undefined}>
                    <time>{v.date}</time>
                    <div>
                      <div className="row">
                        <button type="button" className="link strong" onClick={() => setVersion(v.version)} title={`Check out v${v.version}`}>
                          v{v.version}
                        </button>
                        <Pill tone={v.tone}>{v.outcome}</Pill>
                        {v.version === asset.version && <Badge>Current</Badge>}
                        {v.version === version && v.version !== asset.version && <Badge>Viewing</Badge>}
                      </div>
                      <div style={{ marginTop: 4 }}>
                        <span className="actor">{dir.get(v.byId)?.name ?? "—"}</span> {v.summary && <span className="role">· {v.summary}</span>}
                      </div>
                      <div className="small muted mono">{v.fileName}</div>
                      <div className="ws-history-actions">
                        {v.version !== version && (
                          <button type="button" className="btn sm" onClick={() => setVersion(v.version)}>
                            <Eye size={12} /> Check out this version
                          </button>
                        )}
                        {v.version !== version && (
                          <button type="button" className="btn sm" onClick={() => setCompareWith(v.version)}>
                            Compare with v{version}
                          </button>
                        )}
                        {canRestore && v.version !== asset.version && (
                          <button type="button" className="btn sm" onClick={() => restore(v.version)} disabled={pending}>
                            <RotateCcw size={12} /> Restore this version
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {tab === "disclosures" && (
              <ul className="disc-list">
                {disclosures.map((d) => (
                  <li key={d.kind}>
                    <div className="row">
                      <span className="strong">{d.kind}</span>
                      <span className="small muted">· {d.placement}</span>
                      <span style={{ marginLeft: "auto" }}>
                        <Pill tone={d.present ? "pass" : "fail"}>{d.present ? "Present" : "Missing"}</Pill>
                      </span>
                    </div>
                    <p className="small muted">{d.present ? d.text : `Expected: ${d.text}`}</p>
                  </li>
                ))}
                {disclosures.length === 0 && <p className="muted">No disclosures are required for this product and channel.</p>}
              </ul>
            )}
            {tab === "audit" &&
              (audit === null ? (
                <p className="muted">Your role can’t view the audit trail. Reviewers, Legal, principals and admins can.</p>
              ) : (
                <>
                  <div className="row" style={{ marginBottom: 8 }}>
                    <span className="small muted">System-written, append-only. Newest first.</span>
                    <a className="btn sm" style={{ marginLeft: "auto" }} href={`/api/audit/${asset.id}`} download>
                      <Download size={12} /> Export
                    </a>
                  </div>
                  <ul className="events">
                    {audit.map((e) => {
                      const u = dir.get(e.actorId);
                      return (
                        <li key={e.id}>
                          <time>{e.at}</time>
                          <div>
                            <span className="actor">{u?.name ?? "System"}</span> {u && <span className="role">({roleName(u.roles[0])})</span>}
                            <div className="row" style={{ marginTop: 2, flexWrap: "wrap" }}>
                              <code>{e.action}</code>
                              {e.target && <code className="muted">{e.target}</code>}
                              {e.version && <Badge>v{e.version}</Badge>}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </>
              ))}
          </div>
        </section>
      </div>

      {confirmingSignoff && (
        <ConfirmDialog
          title="Give final sign-off?"
          confirmLabel="Yes, give final sign-off"
          busy={pending}
          onCancel={() => setConfirmingSignoff(false)}
          onConfirm={() => {
            setConfirmingSignoff(false);
            move("final_signoff", "Signed off. The asset is locked.");
          }}
        >
          <p>
            You’re signing off <strong>{asset.name}</strong> <span className="mono">v{asset.version}</span> as {me.name}.
          </p>
          <ul className="confirm-list">
            <li>This version is locked. Nobody can change it; any edit needs a new version and a new review.</li>
            <li>Your sign-off is recorded in the audit trail with your name and the time.</li>
            <li>{dir.get(asset.ownerId)?.name ?? "The submitter"} is told it’s approved, and it can be published.</li>
          </ul>
          {openComments > 0 && (
            <p className="confirm-warn">
              {openComments} comment{openComments === 1 ? " is" : "s are"} still open on this asset.
            </p>
          )}
        </ConfirmDialog>
      )}

      {asking && (
        <ReasonDialog
          {...(asking === "escalate"
            ? {
                title: "Escalate to Legal",
                help: "Legal is notified and the review is assigned to them. Say what needs a legal view.",
                placeholder: "e.g. The headline may read as a commitment to lend.",
                submitLabel: "Escalate",
              }
            : {
                title: "Request changes",
                help: `${dir.get(asset.ownerId)?.name ?? "The submitter"} sees this note at the top of their workspace. Say what to change; failed checklist items are listed for them too.`,
                placeholder: "e.g. Move the go-to APR next to the 0% offer, and swap the unsubscribe link for the production one.",
                submitLabel: "Send back to submitter",
                initial: items
                  .filter((i) => i.result === "fail")
                  .map((i) => `• ${i.title}${i.note ? `: ${i.note}` : ""}`)
                  .join("\n"),
              })}
          onCancel={() => setAsking(null)}
          onSubmit={(reason) => {
            const which = asking;
            setAsking(null);
            if (which === "escalate") move("escalate", "Escalated to Legal.", reason);
            else move("request_changes", "Changes requested. The submitter has been notified.", reason);
          }}
        />
      )}

      {toast && (
        <div className={`toast ${toast.error ? "error" : ""}`} role={toast.error ? "alert" : "status"}>
          {toast.text}
        </div>
      )}
    </div>
  );
}

function CheckRow({
  item,
  aiOpen,
  editable,
  pin,
  onPin,
  onSet,
  canPropose,
  onPitfall,
}: {
  item: ChecklistItem;
  /** Can mark failures as common pitfalls (pitfall.propose). */
  canPropose: boolean;
  onPitfall: (action: () => Promise<ActionResult>, success?: string) => void;
  /** Expand the AI note (set for all items from the checklist header). */
  aiOpen: boolean;
  editable: boolean;
  pin: number | null;
  onPin: (p: number) => void;
  onSet: (r: CheckResult, note?: string) => void;
}) {
  const [noting, setNoting] = useState(false);
  const [aiShown, setAiShown] = useState(false);
  const aiExpanded = aiOpen || aiShown;
  const [draft, setDraft] = useState(item.note ?? "");
  const r = item.result;
  // While the note form is open, ✕ shows as chosen (the failure saves once it has a note).
  const shown: CheckResult = noting ? "fail" : r;
  const click = (next: CheckResult) => {
    // A failure needs a note: ✕ opens the note form; clicking it again closes it.
    if (next === "fail" && r !== "fail") return setNoting(!noting);
    // Any other choice closes the form and applies directly, so ✕ ↔ ✓ is one click either way.
    setNoting(false);
    if (next === shown) return onSet("pending"); // clicking the chosen button clears it
    if (next !== r) onSet(next);
  };
  return (
    <li className={`check-item ${r}`}>
      <div className="result-btns" role="group" aria-label={`Result for ${item.code}`}>
        <button type="button" className="r-pass" aria-pressed={shown === "pass"} disabled={!editable} onClick={() => click("pass")} aria-label="Pass">
          <Check size={14} strokeWidth={2.5} aria-hidden />
        </button>
        <button type="button" className="r-fail" aria-pressed={shown === "fail"} disabled={!editable} onClick={() => click("fail")} aria-label="Fail">
          <X size={14} strokeWidth={2.5} aria-hidden />
        </button>
        <button type="button" className="r-na" aria-pressed={shown === "na"} disabled={!editable} onClick={() => click("na")} aria-label="Not applicable">
          <Minus size={14} strokeWidth={2.5} aria-hidden />
        </button>
      </div>
      <div>
        <div className="title-row">
          <span className="title">{item.title}</span>
          <span className="code">{item.code}</span>
          {item.carriedFrom != null && (
            <span className="tag carried" data-tip={`Result and note from v${item.carriedFrom}. Change it if this version is different.`}>
              from v{item.carriedFrom}
            </span>
          )}
        </div>
        <p className="guidance">{item.guidance}</p>
        {item.ai && (
          <div className="ai-hint">
            <button type="button" className="ai-toggle" aria-expanded={aiExpanded} onClick={() => setAiShown(!aiShown)} disabled={aiOpen}>
              <span className="tag ai">
                <Sparkles size={9} aria-hidden /> {item.ai.verdict === "flagged" ? "AI flagged" : item.ai.verdict === "ok" ? "AI: looks OK" : "AI: can’t tell"}
                {item.ai.override ? " (overridden)" : ""}
              </span>
              {(item.ai.finding || item.ai.override) && (aiExpanded ? <ChevronUp size={12} className="chev" /> : <ChevronDown size={12} className="chev" />)}
            </button>
            {aiExpanded && item.ai.finding && <p className="ai-note muted">{item.ai.finding}</p>}
            {aiExpanded && item.ai.pitfall && (
              <p className="ai-note pitfall-match">
                <Repeat2 size={11} aria-hidden /> Known pitfall: {item.ai.pitfall}
              </p>
            )}
            {aiExpanded && item.ai.override && (
              <div className="override">
                <span className="strong">Submitter overrode:</span> {item.ai.override}
              </div>
            )}
          </div>
        )}
        {noting ? (
          <div className="note">
            <textarea
              className="textarea"
              placeholder="Why does this fail? This becomes a comment linked to the item."
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              autoFocus
            />
            <div className="row" style={{ marginTop: 6 }}>
              <button
                type="button"
                className="btn sm primary"
                disabled={!draft.trim()}
                onClick={() => {
                  onSet("fail", draft.trim());
                  setNoting(false);
                }}
              >
                Mark failed
              </button>
              <button type="button" className="btn sm ghost" onClick={() => setNoting(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          r === "fail" && (
            <div className="note">
              {item.note || <span className="muted">No note.</span>}{" "}
              {pin && (
                <button type="button" className="link" onClick={() => onPin(pin)}>
                  See pin {pin}
                </button>
              )}
            </div>
          )
        )}
        {!noting && r === "fail" && (canPropose || item.pitfalls.some((p) => p.onThisItem)) && (
          <PitfallControl item={item} canPropose={canPropose} onAction={onPitfall} />
        )}
      </div>
    </li>
  );
}

/** On a failed item: mark it as a common pitfall (new or seen again). */
function PitfallControl({
  item,
  canPropose,
  onAction,
}: {
  item: ChecklistItem;
  canPropose: boolean;
  onAction: (action: () => Promise<ActionResult>, success?: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [proposing, setProposing] = useState(false);
  const [title, setTitle] = useState("");
  const [guidance, setGuidance] = useState(item.note ?? "");
  const [example, setExample] = useState("");
  const linked = item.pitfalls.filter((p) => p.onThisItem);
  return (
    <div className="pitfall-ctl">
      {linked.map((p) => (
        <div key={p.id} className={`pitfall-line ${p.status}`} title={p.guidance}>
          <Repeat2 size={12} aria-hidden />
          <span>
            <span className="muted">Common pitfall:</span> <span className="strong">{p.title}</span>
            {p.status === "pending" && <span className="muted"> (pending approval)</span>}
          </span>
        </div>
      ))}
      {canPropose && !linked.length && (
        <button type="button" className="link small pitfall-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? <ChevronUp size={12} aria-hidden /> : <ChevronDown size={12} aria-hidden />}
          Mark as common pitfall
        </button>
      )}
      {open && canPropose && !linked.length && (
        <div className="pitfall-panel">
          {item.pitfalls.length > 0 && (
            <>
              <div className="section-label">Known pitfalls for {item.code}</div>
              <ul className="pitfall-list">
                {item.pitfalls.map((p) => (
                  <li key={p.id}>
                    <div style={{ minWidth: 0 }}>
                      <div className="strong">
                        {p.title} {p.status === "pending" && <span className="tag">Pending</span>}
                      </div>
                      <div className="small muted">
                        {p.guidance} Seen {p.seen} {p.seen === 1 ? "time" : "times"}.
                      </div>
                    </div>
                    <button type="button" className="btn sm" onClick={() => onAction(() => markPitfallSeen(p.id, item.id), "Recorded as seen again")}>
                      Seen here
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {proposing ? (
            <form
              className="pitfall-form"
              onSubmit={(e) => {
                e.preventDefault();
                onAction(async () => {
                  const r = await proposePitfall({ checklistItemId: item.id, title, guidance, example });
                  if (r.ok) {
                    setProposing(false);
                    setOpen(false);
                  }
                  return r;
                }, "Proposed. A principal or admin will review it.");
              }}
            >
              <label className="field">
                <span className="field-label">Short title</span>
                <input className="input" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="Go-to APR only in the footer" autoFocus />
              </label>
              <label className="field">
                <span className="field-label">What to look for</span>
                <textarea className="textarea" value={guidance} maxLength={600} onChange={(e) => setGuidance(e.target.value)} placeholder="Put the go-to APR right next to the intro offer, not only in the footer." />
              </label>
              <label className="field">
                <span className="field-label">Example wording (optional)</span>
                <input className="input" value={example} maxLength={400} onChange={(e) => setExample(e.target.value)} placeholder="Quote from this asset" />
              </label>
              <div className="row">
                <button type="submit" className="btn sm primary" disabled={title.trim().length < 3 || guidance.trim().length < 10}>
                  Propose pitfall
                </button>
                <button type="button" className="btn sm ghost" onClick={() => setProposing(false)}>
                  Cancel
                </button>
                <span className="small muted">A principal or admin approves it before the AI uses it.</span>
              </div>
            </form>
          ) : (
            <button type="button" className="btn sm ghost" onClick={() => setProposing(true)}>
              <Plus size={12} /> Propose a new pitfall
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function CommentsTab({
  comments,
  activePin,
  setActivePin,
  canComment,
  onResolve,
  onPost,
  onMark,
  pending,
}: {
  comments: CommentItem[];
  activePin: number | null;
  setActivePin: (p: number | null) => void;
  canComment: boolean;
  /** Start the comment tool on the asset, when the user may use it. */
  onMark?: () => void;
  onResolve: (c: CommentItem) => void;
  onPost: (body: string) => void;
  pending: boolean;
}) {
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
                    <span className="strong">{u?.name ?? "—"}</span>
                    <span className="when">{c.when}</span>
                    {c.code && <Pill tone="fail">{c.code}</Pill>}
                    <Badge>v{c.version}</Badge>
                    {c.pin && (
                      <button type="button" className="link small" onClick={() => setActivePin(c.pin)}>
                        Pin {c.pin}
                      </button>
                    )}
                    {canComment && (
                      <button type="button" className="link small" style={{ marginLeft: "auto" }} onClick={() => onResolve(c)}>
                        {c.resolved ? "Reopen" : "Resolve"}
                      </button>
                    )}
                  </div>
                  <p className="body"><MentionText text={c.body} /></p>
                </div>
              </div>
              {c.replies.map((r) => {
                const ru = dir.get(r.authorId);
                return (
                  <div key={r.id} className="comment reply">
                    <Avatar name={ru?.name} />
                    <div>
                      <div className="head">
                        <span className="strong">{ru?.name ?? "—"}</span>
                        <span className="when">{r.when}</span>
                      </div>
                      <p className="body"><MentionText text={r.body} /></p>
                    </div>
                  </div>
                );
              })}
            </li>
          );
        })}
        {list.length === 0 && <p className="muted" style={{ padding: "16px 0" }}>No {filter === "all" ? "" : filter} comments.</p>}
      </ul>
      {canComment ? (
        <form
          className="ws-compose"
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.trim()) return;
            onPost(draft.trim());
            setDraft("");
            setFilter("open");
          }}
        >
          <MentionTextarea placeholder="Add a comment… type @ to mention someone" ariaLabel="Comment" value={draft} onChange={setDraft} />
          <div className="row">
            {onMark && (
              <button type="button" className="btn sm ghost" onClick={onMark}>
                <MessageSquarePlus size={13} /> Highlight an area instead
              </button>
            )}
            <button type="submit" className="btn sm primary" style={{ marginLeft: "auto" }} disabled={!draft.trim() || pending}>
              Comment
            </button>
          </div>
        </form>
      ) : (
        <p className="hint" style={{ marginTop: 12 }}>Your role can’t comment on this asset.</p>
      )}
    </>
  );
}

/** A dialog that asks for a required note (escalation reason, changes requested). */
function ReasonDialog({
  title,
  help,
  placeholder,
  submitLabel,
  initial = "",
  onCancel,
  onSubmit,
}: {
  title: string;
  help: string;
  placeholder: string;
  submitLabel: string;
  initial?: string;
  onCancel: () => void;
  onSubmit: (reason: string) => void;
}) {
  const [reason, setReason] = useState(initial);
  return (
    <>
      <div className="scrim" style={{ inset: 0 }} onClick={onCancel} />
      <form
        className="card perm-confirm"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onSubmit={(e) => {
          e.preventDefault();
          if (reason.trim()) onSubmit(reason.trim());
        }}
      >
        <h2>{title}</h2>
        <p className="muted" style={{ margin: "6px 0 12px" }}>
          {help}
        </p>
        <textarea className="textarea" rows={5} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus placeholder={placeholder} />
        <div className="row" style={{ justifyContent: "flex-end", marginTop: 12 }}>
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={!reason.trim()}>
            {submitLabel}
          </button>
        </div>
      </form>
    </>
  );
}

/** Stand-in for the real asset render (image / PDF / sandboxed HTML email) until files are uploaded. */
function Creative({
  detail,
  version,
  label,
  overlay,
}: {
  detail: AssetDetail;
  version: number;
  label?: string;
  /** Comments drawn on the asset, and the comment tool. */
  overlay?: React.ReactNode;
}) {
  const { asset } = detail;
  const disclosures = detail.disclosuresByVersion[version] ?? detail.disclosures;
  const v = detail.versions.find((x) => x.version === version);

  // The uploaded file itself, when it's in storage.
  if (v?.fileUrl) {
    return (
      <div className="creative-wrap">
        {label && <div className="section-label" style={{ marginBottom: 6 }}>{label}</div>}
        <div className="creative creative-file">
          {v.mimeType.startsWith("image/") ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={v.fileUrl} alt={`${asset.name}, v${version}`} />
          ) : (
            <iframe src={v.fileUrl} title={`${asset.name}, v${version}`} sandbox={v.mimeType === "text/html" ? "" : undefined} />
          )}
          {overlay}
        </div>
        <a className="small link" href={v.fileUrl} target="_blank" rel="noreferrer">
          Open {v.fileName}
        </a>
      </div>
    );
  }

  return (
    <div className="creative-wrap">
      {label && <div className="section-label" style={{ marginBottom: 6 }}>{label}</div>}
      <div className="creative">
        <div className="cr-brand">Clearpath</div>
        <div className="cr-hero">
          <div className="cr-headline">{asset.name}</div>
          <div className="cr-cta">{asset.product === "Mortgage prequal" ? "Check your options" : "See if you’re pre-qualified"}</div>
        </div>
        <div className="cr-stats">
          {statsFor(asset.product).map(([v, l]) => (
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
            <p key={d.kind} className={!d.present ? "cr-missing" : undefined}>
              {d.present ? d.text : `[Missing: ${d.kind}]`}
            </p>
          ))}
          <p>Clearpath Financial · 100 Market St, San Francisco, CA 94105 · Unsubscribe</p>
        </div>
        {overlay}
      </div>
    </div>
  );
}

function statsFor(product: string): [string, string][] {
  if (product === "Credit card") return [["0%", "Intro APR"], ["$0", "Annual fee"], ["1.5%", "Cash back"]];
  if (product === "Personal loan") return [["8.99%", "APR from"], ["$50k", "Borrow up to"], ["2 min", "To check rate"]];
  return [["2 min", "To prequalify"], ["No", "Credit impact"], ["CA", "Licensed"]];
}

/** For the submitter: where the asset is, whose move it is, and the one thing to do next. */
function OwnerStatus({
  detail,
  openComments,
  failed,
  nudgedRecently,
  pending,
  onNudge,
  onShow,
}: {
  detail: AssetDetail;
  openComments: number;
  failed: number;
  nudgedRecently: boolean;
  pending: boolean;
  onNudge: () => void;
  onShow: (t: Tab) => void;
}) {
  const dir = useDirectory();
  const { asset } = detail;
  const where = whereIs(asset, (id) => dir.get(id)?.name);
  const waiting = waitingOnReviewers(asset);
  return (
    <section className={`card owner-status ${where.yourTurn ? "your-turn" : ""}`} aria-label="Submission status">
      <div className="owner-status-main">
        <span className="section-label">{where.yourTurn ? "Your turn" : "Where it is"}</span>
        <div className="owner-status-text">
          {where.text} <NudgeMark at={asset.nudgedAt} />
        </div>
        {where.yourTurn && detail.review.revisionNote && (
          <blockquote className="revision-note">
            <p>{detail.review.revisionNote}</p>
            <footer className="small muted">— {dir.get(detail.review.revisionBy)?.name ?? "Your reviewer"}</footer>
          </blockquote>
        )}
        <div className="small muted">
          {where.yourTurn ? (
            <>
              {failed > 0 && (
                <button type="button" className="link" onClick={() => onShow("checklist")}>
                  {failed} failing check{failed === 1 ? "" : "s"}
                </button>
              )}
              {failed > 0 && openComments > 0 && " and "}
              {openComments > 0 && (
                <button type="button" className="link" onClick={() => onShow("comments")}>
                  {openComments} open comment{openComments === 1 ? "" : "s"}
                </button>
              )}
              {failed + openComments > 0 ? " to address in your next version." : "Upload a new version to continue."}
            </>
          ) : waiting ? (
            <>
              In this stage for {formatAge(asset.ageHours)}
              {isStuck(asset) ? ", longer than usual." : "."}
              {nudgedRecently && " You nudged it in the last day."}
            </>
          ) : (
            <>Version {asset.version}.</>
          )}
        </div>
      </div>
      <div className="owner-status-actions">
        {waiting && (
          <button type="button" className="btn" disabled={nudgedRecently || pending} onClick={onNudge} title={nudgedRecently ? "You can nudge once a day" : "Remind the reviewer"}>
            <BellRing size={14} /> {nudgedRecently ? "Nudged" : "Nudge reviewer"}
          </button>
        )}
        {(where.yourTurn || waiting) && (
          <Link href={`/submit?asset=${asset.id}`} className={`btn ${where.yourTurn ? "primary" : ""}`}>
            <Upload size={14} /> Upload new version
          </Link>
        )}
      </div>
    </section>
  );
}
