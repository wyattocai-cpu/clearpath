"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, BellRing, CalendarClock, Check, ChevronDown, LayoutGrid, Plus, Settings2, Table2, X } from "lucide-react";
import { Avatar, Badge, DueTag, NudgeMark, Person, RiskPill, StagePill, Thumb } from "@/components/kit";
import { dueThisWeek } from "@/lib/due";
import { useCatalog, useCurrentUser, useDirectory } from "@/components/user-context";
import { FilterInput, useQueryContext } from "@/components/filter-input";
import { matchesQuery, parseQuery } from "@/lib/filter-query";
import {
  BOARD_STAGES,
  CHANNELS,
  type Asset,
  type Risk,
  type Stage,
  formatAge,
  isStuck,
  stageLabel,
} from "@/lib/domain";
import { useStored } from "@/lib/use-stored";

type TileKey = "mine" | "revision" | "escalated" | "stuck" | "promos";

const TILES: { key: TileKey; label: string; tone?: string; sub: (n: Asset[]) => string; test: (a: Asset, me: string) => boolean }[] = [
  { key: "mine", label: "Needs my review", test: (a, me) => a.assigneeId === me && ["triage", "checklist", "principal"].includes(a.stage), sub: (l) => `${l.filter((a) => dueDay(a) <= 7).length} due this week` },
  { key: "revision", label: "In revision", test: (a) => a.stage === "revisions", sub: () => "Waiting on submitters" },
  { key: "escalated", label: "Escalated", tone: "escalated", test: (a) => a.stage === "escalation", sub: () => "With Legal" },
  { key: "stuck", label: "Stuck > 3 days", tone: "warn", test: isStuck, sub: (l) => (l.length ? `Oldest ${Math.max(...l.map((a) => Math.round(a.ageHours / 24)))} days` : "None") },
  { key: "promos", label: "Promos expiring", tone: "fail", test: (a) => !!a.promoExpiring, sub: () => "Within 14 days — pull or renew" },
];

/** Item metadata a person can show or hide, per view (Queue settings menu). */
type Field = "thumb" | "id" | "version" | "product" | "channel" | "stage" | "assignee" | "risk" | "age" | "due";
const FIELD_LABEL: Record<Field, string> = {
  thumb: "Thumbnail",
  id: "Asset ID",
  version: "Version",
  product: "Product",
  channel: "Channel",
  stage: "Stage",
  assignee: "Assignee",
  risk: "Risk",
  age: "Age",
  due: "Due date",
};
const VIEW_FIELDS: Record<"table" | "board", Field[]> = {
  table: ["thumb", "id", "version", "product", "channel", "stage", "assignee", "risk", "age", "due"],
  // Board columns are stages, so stage isn't a card field.
  board: ["thumb", "id", "version", "product", "channel", "assignee", "risk", "age", "due"],
};

/** Hidden fields for a view, kept in localStorage as a comma list. */
function useHiddenFields(view: "table" | "board") {
  const [raw, setRaw] = useStored<string>(`cp.queue.hidden.${view}`, "");
  const hidden = new Set(raw.split(",").filter(Boolean) as Field[]);
  const toggle = (f: Field) => {
    const next = new Set(hidden);
    if (next.has(f)) next.delete(f);
    else next.add(f);
    setRaw([...next].join(","));
  };
  return { show: (f: Field) => !hidden.has(f), toggle, reset: () => setRaw(""), count: hidden.size };
}
type Show = (f: Field) => boolean;

const cmp = (x: number, y: number) => (x === y ? 0 : x < y ? -1 : 1);

/** Days from today until the due date (Infinity when there's none). */
function dueDay(a: Asset): number {
  if (a.dueISO) return Math.round((new Date(`${a.dueISO}T12:00:00Z`).getTime() - Date.now()) / 86_400_000);
  const m = a.due.match(/(\d+) Dec/);
  return m ? Number(m[1]) - 5 : Infinity;
}

export function QueueView({ assets }: { assets: Asset[] }) {
  /** Assets still moving through review, plus published ones whose promo is ending (Locked / Published / Expired live in the Library). */
  const ACTIVE = useMemo(() => assets.filter((a) => BOARD_STAGES.includes(a.stage) || a.promoExpiring), [assets]);
  const currentUser = useCurrentUser();
  const catalog = useCatalog();
  const productOptions = [...new Set(catalog.products.map((p) => p.label))];
  const router = useRouter();
  const [view, setView] = useStored<"table" | "board">("cp.queue.view", "table");
  const [tile, setTile] = useState<TileKey | null>(null);
  const [onlyMine, setOnlyMine] = useState(false);
  const [onlyNudged, setOnlyNudged] = useState(false);
  const [dueSoon, setDueSoon] = useState(false);
  const [product, setProduct] = useState<string | null>(null);
  const [channel, setChannel] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [risk, setRisk] = useState<Risk | null>(null);
  const [sort, setSort] = useState<"due" | "age" | "name">("due");
  const fields = useHiddenFields(view);
  const [query, setQuery] = useState(useSearchParams().get("q") ?? "");
  const qctx = useQueryContext();
  const parsed = useMemo(() => parseQuery(query), [query]);

  const filtered = useMemo(() => {
    let list = ACTIVE.filter((a) => {
      if (!matchesQuery(a, parsed, qctx)) return false;
      if (tile && !TILES.find((t) => t.key === tile)!.test(a, currentUser.id)) return false;
      if (onlyMine && a.assigneeId !== currentUser.id) return false;
      if (onlyNudged && !a.nudgedAt) return false;
      if (dueSoon && !dueThisWeek(a.dueISO)) return false;
      if (product && a.product !== product) return false;
      if (channel && a.channel !== channel) return false;
      if (stage && view === "table" && a.stage !== stage) return false;
      if (risk && a.risk !== risk) return false;
      return true;
    });
    list = [...list].sort((a, b) =>
      sort === "due" ? cmp(dueDay(a), dueDay(b)) : sort === "age" ? b.ageHours - a.ageHours : a.name.localeCompare(b.name),
    );
    return list;
  }, [ACTIVE, parsed, qctx, tile, onlyMine, onlyNudged, dueSoon, product, channel, stage, risk, sort, view, currentUser.id]);

  const clearAll = () => {
    setQuery("");
    setTile(null);
    setOnlyMine(false);
    setOnlyNudged(false);
    setDueSoon(false);
    setProduct(null);
    setChannel(null);
    setStage(null);
    setRisk(null);
  };

  const open = (a: Asset) => router.push(`/assets/${a.id}`);

  return (
    <div className={`queue ${view === "board" ? "queue-board-mode" : ""}`}>
      <div className="page-head">
        <h1>Queue</h1>
        <div className="actions">
          <Link href="/submit" className="btn primary">
            <Plus size={14} /> New submission
          </Link>
        </div>
      </div>

      {view === "table" ? (
        <div className="q-tiles">
          {TILES.map((t) => {
            const list = ACTIVE.filter((a) => t.test(a, currentUser.id));
            return (
              <button
                key={t.key}
                type="button"
                className={`tile ${t.tone ?? ""} ${tile === t.key ? "active" : ""}`}
                aria-pressed={tile === t.key}
                onClick={() => setTile(tile === t.key ? null : t.key)}
              >
                <span className="section-label">{t.label}</span>
                <span className="value">{list.length}</span>
                <span className="sub" title={t.sub(list)}>{t.sub(list)}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="q-strip card">
          {TILES.map((t) => (
            <button
              key={t.key}
              type="button"
              className={`q-strip-item ${t.tone ?? ""} ${tile === t.key ? "active" : ""}`}
              aria-pressed={tile === t.key}
              onClick={() => setTile(tile === t.key ? null : t.key)}
            >
              <span>{t.label}</span>
              <span className="strong tnum">{ACTIVE.filter((a) => t.test(a, currentUser.id)).length}</span>
            </button>
          ))}
        </div>
      )}

      <div className="q-toolbar">
        <div className="segmented" role="group" aria-label="View">
          <button type="button" aria-pressed={view === "table"} onClick={() => setView("table")}>
            <Table2 size={13} /> Table
          </button>
          <button type="button" aria-pressed={view === "board"} onClick={() => setView("board")}>
            <LayoutGrid size={13} /> Board
          </button>
        </div>
        <FilterInput value={query} onChange={setQuery} className="q-filter" placeholder="Filter: assignee:me risk:high submitter:dana…" label="Filter the queue" />
        <FilterChip label="Product" value={product} options={productOptions} onChange={setProduct} />
        <FilterChip label="Channel" value={channel} options={[...CHANNELS]} onChange={setChannel} />
        {view === "table" && (
          <FilterChip
            label="Stage"
            value={stage ? stageLabel(stage) : null}
            options={BOARD_STAGES.map(stageLabel)}
            onChange={(v) => setStage(v ? BOARD_STAGES.find((s) => stageLabel(s) === v)! : null)}
          />
        )}
        {onlyMine && (
          <button type="button" className="chip on" onClick={() => setOnlyMine(false)}>
            Assignee: Me <X size={12} />
          </button>
        )}
        <FilterChip label="Risk" value={risk} options={["High", "Standard", "Low"]} onChange={(v) => setRisk(v as Risk | null)} />
        <button type="button" className={`chip ${dueSoon ? "on" : ""}`} aria-pressed={dueSoon} onClick={() => setDueSoon(!dueSoon)} title="Overdue or due in the next 7 days">
          <CalendarClock size={12} /> Due this week <span className="tnum muted">{ACTIVE.filter((a) => dueThisWeek(a.dueISO)).length}</span>
          {dueSoon && <X size={12} />}
        </button>
        {(onlyNudged || ACTIVE.some((a) => a.nudgedAt)) && (
          <button type="button" className={`chip ${onlyNudged ? "on" : ""}`} aria-pressed={onlyNudged} onClick={() => setOnlyNudged(!onlyNudged)}>
            <BellRing size={12} /> Nudged <span className="tnum muted">{ACTIVE.filter((a) => a.nudgedAt).length}</span>
            {onlyNudged && <X size={12} />}
          </button>
        )}
        <button type="button" className="toggle-field" onClick={() => setOnlyMine(!onlyMine)}>
          <span className="toggle" role="switch" aria-checked={onlyMine} />
          Only mine
        </button>
        <div className="q-toolbar-end">
          {view === "table" && (
            <>
              <Menu
                trigger={
                  <>
                    Sort: {sort === "due" ? "Due date" : sort === "age" ? "Age" : "Name"} <ArrowDown size={12} />
                  </>
                }
                items={[
                  { label: "Due date", checked: sort === "due", onSelect: () => setSort("due") },
                  { label: "Age (oldest first)", checked: sort === "age", onSelect: () => setSort("age") },
                  { label: "Name", checked: sort === "name", onSelect: () => setSort("name") },
                ]}
              />
            </>
          )}
          <Menu
            bordered
            trigger={
              <>
                Saved view: {tile === "mine" ? "Needs my review" : tile === "stuck" ? "Stuck work" : onlyMine ? "My assets" : "All active"}{" "}
                <ChevronDown size={12} />
              </>
            }
            items={[
              { label: "All active", onSelect: clearAll },
              { label: "Needs my review", onSelect: () => (clearAll(), setTile("mine")) },
              { label: "My assets", onSelect: () => (clearAll(), setOnlyMine(true)) },
              { label: "Stuck work", onSelect: () => (clearAll(), setTile("stuck")) },
            ]}
          />
          <Menu
            icon
            label={`${view === "table" ? "Table" : "Board"} display settings`}
            trigger={
              <>
                <Settings2 size={15} aria-hidden />
                {fields.count > 0 && <span className="q-settings-dot" aria-hidden />}
              </>
            }
            keepOpen
            heading={view === "table" ? "Show in table rows" : "Show on board cards"}
            items={[
              ...VIEW_FIELDS[view].map((f) => ({ label: FIELD_LABEL[f], checked: fields.show(f), onSelect: () => fields.toggle(f) })),
              ...(fields.count > 0 ? [{ label: "Show all", onSelect: fields.reset, divider: true }] : []),
            ]}
          />
        </div>
      </div>

      {view === "table" ? (
        <QueueTable list={filtered} show={fields.show} onOpen={open} onClear={clearAll} sort={sort} />
      ) : (
        <QueueBoard list={filtered} show={fields.show} onOpen={open} />
      )}
    </div>
  );
}

function QueueTable({ list, show, onOpen, onClear, sort }: { list: Asset[]; show: Show; onOpen: (a: Asset) => void; onClear: () => void; sort: string }) {
  return (
    <div className="card flush q-table-wrap">
      <div className="q-table-scroll">
        <table className="table q-table">
          <thead>
            <tr>
              <th className="c-asset">Asset</th>
              {show("product") && <th>Product</th>}
              {show("channel") && <th>Channel</th>}
              {show("stage") && <th>Stage</th>}
              {show("assignee") && <th>Assignee</th>}
              {show("risk") && <th>Risk</th>}
              {show("age") && <th className="num">Age {sort === "age" && "↓"}</th>}
              {show("due") && <th>Due {sort === "due" && "↓"}</th>}
            </tr>
          </thead>
          <tbody>
            {list.map((a) => (
              <tr key={a.id} className="clickable" onClick={() => onOpen(a)}>
                <td className="c-asset">
                  <div className="asset-cell">
                    {show("thumb") && <Thumb asset={a} className="sm" />}
                    <div style={{ minWidth: 0 }}>
                      <Link href={`/assets/${a.id}`} className="name" onClick={(e) => e.stopPropagation()}>
                        {a.name}
                      </Link>{" "}
                      <NudgeMark at={a.nudgedAt} />
                      {(show("id") || show("version")) && (
                        <div className="meta">{[show("id") && a.id, show("version") && `v${a.version}`].filter(Boolean).join(" · ")}</div>
                      )}
                    </div>
                  </div>
                </td>
                {show("product") && <td>{a.product}</td>}
                {show("channel") && <td>{a.channel}</td>}
                {show("stage") && (
                  <td>
                    <StagePill stage={a.stage} />
                  </td>
                )}
                {show("assignee") && (
                  <td>
                    <Person userId={a.assigneeId} />
                  </td>
                )}
                {show("risk") && (
                  <td>
                    <RiskPill risk={a.risk} />
                  </td>
                )}
                {show("age") && <td className={`num ${isStuck(a) ? "stuck" : ""}`}><span title={isStuck(a) ? "Stuck: in this stage over 3 days" : undefined}>{formatAge(a.ageHours)}</span></td>}
                {show("due") && <td>{a.dueISO ? <DueTag iso={a.dueISO} compact /> : <span className="muted">—</span>}</td>}
              </tr>
            ))}
            {list.length === 0 && (
              <tr>
                <td colSpan={8} className="muted" style={{ textAlign: "center", height: 120 }}>
                  Nothing matches these filters.{" "}
                  <button type="button" className="link" onClick={onClear}>
                    Clear filters
                  </button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="pager">
        <span className="tnum">
          1–{list.length} of {list.length}
        </span>
        <span>Rows per page: 25</span>
        <div className="pages">
          <button type="button" aria-label="Previous page" disabled>‹</button>
          <button type="button" aria-current="page">1</button>
          <button type="button" aria-label="Next page" disabled>›</button>
        </div>
      </div>
    </div>
  );
}

function QueueBoard({ list, show, onOpen }: { list: Asset[]; show: Show; onOpen: (a: Asset) => void }) {
  const dir = useDirectory();
  // Nudged assets rise to the top of their column (most recent nudge first).
  const nudgeOrder = (a: Asset, b: Asset) => (b.nudgedAt ?? "").localeCompare(a.nudgedAt ?? "");
  const cols = BOARD_STAGES.map((s) => ({ stage: s, items: list.filter((a) => a.stage === s).sort(nudgeOrder) }));
  const max = Math.max(1, ...cols.map((c) => c.items.length));
  return (
    <div className="q-board">
      {cols.map((c) => {
        const busiest = c.items.length === max && max > 1;
        return (
          <section key={c.stage} className={`q-col ${busiest ? "busy" : ""}`} aria-label={stageLabel(c.stage)}>
            <header className="q-col-head">
              <div className="row">
                <span className="strong">{stageLabel(c.stage)}</span>
                <span className="muted tnum">{c.items.length}</span>
              </div>
              <div className="q-load">
                <span style={{ width: `${(c.items.length / max) * 100}%` }} />
              </div>
            </header>
            <div className="q-col-body">
              {c.items.map((a) => (
                <article
                  key={a.id}
                  className={`board-card ${isStuck(a) ? "stuck" : ""} ${a.nudgedAt ? "nudged" : ""}`}
                  tabIndex={0}
                  onClick={() => onOpen(a)}
                  onKeyDown={(e) => e.key === "Enter" && onOpen(a)}
                >
                  {show("thumb") && <Thumb asset={a} />}
                  <div className="name">{a.name}</div>
                  {(show("product") || show("channel") || show("id")) && (
                    <div className="card-meta">
                      {(show("product") || show("channel")) && <div>{[show("product") && a.product, show("channel") && a.channel].filter(Boolean).join(" · ")}</div>}
                      {show("id") && <div className="mono">{a.id}</div>}
                    </div>
                  )}
                  <div className="foot">
                    {show("risk") && <RiskPill risk={a.risk} />}
                    {show("version") && <Badge>v{a.version}</Badge>}
                    <NudgeMark at={a.nudgedAt} />
                    {show("due") && <DueTag iso={a.dueISO} compact />}
                    {show("age") && <span className="age" title={isStuck(a) ? "Stuck: in this stage over 3 days" : undefined}>{formatAge(a.ageHours)}</span>}
                    {show("assignee") && (
                      <span title={dir.get(a.assigneeId)?.name ?? "Unassigned"}>
                        <Avatar name={dir.get(a.assigneeId)?.name} />
                      </span>
                    )}
                  </div>
                </article>
              ))}
              {c.items.length === 0 && <p className="muted small q-empty">Nothing here</p>}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/* ---- small dropdowns ---- */

function FilterChip({ label, value, options, onChange }: { label: string; value: string | null; options: string[]; onChange: (v: string | null) => void }) {
  if (value) {
    return (
      <button type="button" className="chip on" onClick={() => onChange(null)} aria-label={`Clear ${label} filter`}>
        {label}: {value} <X size={12} />
      </button>
    );
  }
  return (
    <Menu
      chip
      trigger={
        <>
          {label} <ChevronDown size={12} />
        </>
      }
      items={options.map((o) => ({ label: o, onSelect: () => onChange(o) }))}
    />
  );
}

type MenuItem = { label: string; checked?: boolean; divider?: boolean; onSelect: () => void };

function Menu({
  trigger,
  items,
  chip,
  bordered,
  keepOpen,
  icon,
  label,
  heading,
}: {
  trigger: React.ReactNode;
  items: MenuItem[];
  chip?: boolean;
  bordered?: boolean;
  keepOpen?: boolean;
  /** Square icon button (give it a label). */
  icon?: boolean;
  label?: string;
  heading?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        type="button"
        className={icon ? "icon-btn" : chip ? "chip" : bordered ? "btn" : "btn ghost"}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={label}
        title={label}
        onClick={() => setOpen(!open)}
      >
        {trigger}
      </button>
      {open && (
        <div className="menu" role="menu" aria-label={heading ?? label} style={{ top: "calc(100% + 4px)", left: chip ? 0 : undefined, right: chip ? undefined : 0 }}>
          {heading && <div className="menu-heading label">{heading}</div>}
          {items.map((it) => (
            <button
              className={it.divider ? "menu-divided" : undefined}
              key={it.label}
              type="button"
              role={it.checked === undefined ? "menuitem" : "menuitemcheckbox"}
              aria-checked={it.checked}
              onClick={() => {
                it.onSelect();
                if (!keepOpen) setOpen(false);
              }}
            >
              {it.checked !== undefined && <span style={{ width: 13, display: "inline-flex" }}>{it.checked && <Check size={13} strokeWidth={2.5} aria-hidden />}</span>}
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
