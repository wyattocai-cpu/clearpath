"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { BellRing, Plus, Upload } from "lucide-react";
import { Badge, DueTag, NudgeMark, StagePill } from "@/components/kit";
import { FilterInput, useQueryContext } from "@/components/filter-input";
import { useCurrentUser, useDirectory } from "@/components/user-context";
import { nudgeReview } from "@/lib/actions/review";
import { matchesQuery, parseQuery } from "@/lib/filter-query";
import { type Asset, formatAge, isStuck } from "@/lib/domain";
import { waitingOnReviewers, whereIs } from "@/lib/where";

type TileKey = "changes" | "review" | "approved" | "past";

const TILES: { key: TileKey; label: string; tone?: string; test: (a: Asset) => boolean; sub: string }[] = [
  { key: "changes", label: "Needs your changes", tone: "warn", test: (a) => a.stage === "revisions", sub: "Reviewers are waiting on you" },
  { key: "review", label: "In review", test: waitingOnReviewers, sub: "With reviewers now" },
  { key: "approved", label: "Approved", tone: "pass", test: (a) => a.stage === "locked" || a.stage === "published", sub: "Signed off or live" },
  { key: "past", label: "Closed", test: (a) => a.stage === "expired" || a.stage === "withdrawn", sub: "Pulled or withdrawn" },
];

/** Most urgent first: your turn, then stuck, then everything waiting, then done. */
function rank(a: Asset) {
  if (a.stage === "revisions") return 0;
  if (waitingOnReviewers(a)) return isStuck(a) ? 1 : 2;
  if (a.stage === "locked" || a.stage === "published") return 3;
  return 4;
}

export function SubmissionsView({ assets }: { assets: Asset[] }) {
  const canSubmit = useCurrentUser().can("asset.submit") !== "off";
  const router = useRouter();
  const dir = useDirectory();
  const qctx = useQueryContext();
  const [tile, setTile] = useState<TileKey | null>(null);
  const [query, setQuery] = useState(useSearchParams().get("q") ?? "");
  const [pending, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  /** Page-load time, for "nudged in the last 24 hours" (the database enforces it either way). */
  const [now] = useState(() => Date.now());
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const parsed = useMemo(() => parseQuery(query), [query]);

  const list = useMemo(
    () =>
      assets
        .filter((a) => matchesQuery(a, parsed, qctx) && (!tile || TILES.find((t) => t.key === tile)!.test(a)))
        .sort((a, b) => rank(a) - rank(b) || (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "")),
    [assets, parsed, qctx, tile],
  );
  const current = list.filter((a) => rank(a) <= 2);
  const past = list.filter((a) => rank(a) > 2);

  const flash = (text: string, error = false) => {
    setToast({ text, error });
    window.setTimeout(() => setToast(null), error ? 5000 : 2600);
  };

  const nudge = (a: Asset) => {
    setBusyId(a.id);
    startTransition(async () => {
      const r = await nudgeReview(a.reviewId!);
      setBusyId(null);
      if (r.ok) flash(`Nudged. ${dir.get(a.assigneeId)?.name ?? "The review team"} has been notified.`);
      else flash(r.error, true);
    });
  };

  const renderRow = (a: Asset) => {
    const where = whereIs(a, (id) => dir.get(id)?.name);
    const nudgedRecently = !!a.nudgedAt && new Date(a.nudgedAt).getTime() > now - 24 * 3_600_000;
    return (
      <tr key={a.id} className="clickable" onClick={() => router.push(`/assets/${a.id}`)}>
        <td className="c-asset">
          <div className="asset-cell">
            <div style={{ minWidth: 0 }}>
              <Link href={`/assets/${a.id}`} className="name" onClick={(e) => e.stopPropagation()}>
                {a.name}
              </Link>{" "}
              <NudgeMark at={a.nudgedAt} />
              <div className="meta">
                {a.id} v{a.version}, {a.product}, {a.channel}
              </div>
            </div>
          </div>
        </td>
        <td>
          <StagePill stage={a.stage} />
        </td>
        <td className={where.yourTurn ? "subs-your-turn" : undefined}>{where.text}</td>
        <td className={`num ${isStuck(a) ? "stuck" : ""}`}>{rank(a) <= 2 ? formatAge(a.ageHours) : "—"}</td>
        <td>{rank(a) <= 2 && a.dueISO ? <DueTag iso={a.dueISO} compact /> : <span className="muted">—</span>}</td>
        <td className="subs-action" onClick={(e) => e.stopPropagation()}>
          {a.stage === "revisions" ? (
            <Link href={`/submit?asset=${a.id}`} className="btn sm primary">
              <Upload size={12} /> Upload new version
            </Link>
          ) : waitingOnReviewers(a) ? (
            <button
              type="button"
              className="btn sm"
              disabled={nudgedRecently || (pending && busyId === a.id)}
              title={nudgedRecently ? "You can nudge once a day" : "Remind reviewers about this submission"}
              onClick={() => nudge(a)}
            >
              <BellRing size={12} /> {nudgedRecently ? "Nudged" : busyId === a.id ? "Nudging…" : "Nudge"}
            </button>
          ) : (
            <Link href={`/assets/${a.id}`} className="btn sm ghost">
              Open
            </Link>
          )}
        </td>
      </tr>
    );
  };

  const renderTable = (rows: Asset[], empty: string) => (
    <div className="card flush q-table-wrap">
      <div className="q-table-scroll">
        <table className="table q-table">
          <thead>
            <tr>
              <th className="c-asset">Asset</th>
              <th>Stage</th>
              <th>Where it is</th>
              <th className="num">In stage</th>
              <th>Due</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map(renderRow)}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="muted" style={{ textAlign: "center", height: 80 }}>
                  {empty}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="queue subs">
      <div className="page-head">
        <h1>My submissions</h1>
        <span className="meta tnum">{assets.length} total</span>
        {canSubmit && (
          <div className="actions">
            <Link href="/submit" className="btn primary">
              <Plus size={14} /> New submission
            </Link>
          </div>
        )}
      </div>

      <div className="q-strip" role="group" aria-label="Quick filters">
        {TILES.map((t) => (
          <button
            key={t.key}
            type="button"
            className={`q-strip-item ${t.tone ?? ""} ${tile === t.key ? "active" : ""}`}
            aria-pressed={tile === t.key}
            title={t.sub}
            onClick={() => setTile(tile === t.key ? null : t.key)}
          >
            <span>{t.label}</span>
            <span className="strong tnum">{assets.filter(t.test).length}</span>
          </button>
        ))}
      </div>

      <div className="q-toolbar">
        <FilterInput value={query} onChange={setQuery} className="q-filter" placeholder="Search your submissions, or stage:revisions…" label="Search your submissions" />
        <span className="small muted">Waiting too long? Nudge it, and the reviewer holding it gets a reminder (once a day).</span>
      </div>

      <h2 className="subs-head">Current</h2>
      {renderTable(current, assets.length ? "Nothing in progress matches." : "You haven’t submitted anything yet.")}

      {past.length > 0 && (
        <>
          <h2 className="subs-head">
            Past <Badge>{past.length}</Badge>
          </h2>
          {renderTable(past, "")}
        </>
      )}

      {toast && (
        <div className={`toast ${toast.error ? "error" : ""}`} role={toast.error ? "alert" : "status"}>
          {toast.text}
        </div>
      )}
    </div>
  );
}
