"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Download, LayoutGrid, List, X } from "lucide-react";
import { Badge, DueTag, Person, Pill, RiskPill, StagePill, Thumb } from "@/components/kit";
import { FilterInput, useQueryContext } from "@/components/filter-input";
import { matchesQuery, parseQuery } from "@/lib/filter-query";
import { useCurrentUser, useDirectory } from "@/components/user-context";
import {
  AFFILIATES,
  CHANNELS,
  PRODUCTS,
  type Asset,
  type LibraryStatus,
  auditFor,
  libraryStatus,
  updatedISO,
  versionsFor,
} from "@/lib/mock-data";
import { useStored } from "@/lib/use-stored";

const STATUSES: LibraryStatus[] = ["In review", "Approved", "Published", "Expired"];
const AFFILIATE_OPTS = ["Clearpath only", ...AFFILIATES];

type FilterKey = "product" | "channel" | "status" | "affiliate";

const fmtDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

const affiliateOf = (a: Asset) => a.affiliate ?? "Clearpath only";

export function LibraryView({ assets: ASSETS }: { assets: Asset[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [layout, setLayout] = useStored<"grid" | "list">("cp.library.layout", "grid");
  const [sort, setSort] = useState<"updated" | "name">("updated");
  const [q, setQ] = useState(params.get("q") ?? "");

  const selected = {
    product: params.getAll("product"),
    channel: params.getAll("channel"),
    status: params.getAll("status"),
    affiliate: params.getAll("affiliate"),
  };
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const openId = params.get("asset");
  const openAsset = openId ? ASSETS.find((a) => a.id === openId) : undefined;

  /** Filters live in the URL so a filtered view (or open drawer) can be shared. */
  const update = (mut: (p: URLSearchParams) => void) => {
    const next = new URLSearchParams(params.toString());
    mut(next);
    const s = next.toString();
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
  };

  const toggle = (key: FilterKey, value: string) =>
    update((p) => {
      const cur = p.getAll(key);
      p.delete(key);
      (cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value]).forEach((v) => p.append(key, v));
    });

  const qctx = useQueryContext();
  const parsed = useMemo(() => parseQuery(q), [q]);
  const match = (a: Asset, skip?: FilterKey) => {
    if (!matchesQuery(a, parsed, qctx)) return false;
    if (skip !== "product" && selected.product.length && !selected.product.includes(a.product)) return false;
    if (skip !== "channel" && selected.channel.length && !selected.channel.includes(a.channel)) return false;
    if (skip !== "status" && selected.status.length && !selected.status.includes(libraryStatus(a.stage))) return false;
    if (skip !== "affiliate" && selected.affiliate.length && !selected.affiliate.includes(affiliateOf(a))) return false;
    if (from && updatedISO(a) < from) return false;
    if (to && updatedISO(a) > to) return false;
    return true;
  };

  const results = useMemo(() => {
    const list = ASSETS.filter((a) => match(a));
    return [...list].sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name) : updatedISO(b).localeCompare(updatedISO(a))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ASSETS, params, parsed, qctx, sort]);

  const activeCount = selected.product.length + selected.channel.length + selected.status.length + selected.affiliate.length + (from ? 1 : 0) + (to ? 1 : 0);

  const openDrawer = (a: Asset) => update((p) => p.set("asset", a.id));
  const closeDrawer = () => update((p) => p.delete("asset"));

  const groups: { key: FilterKey; label: string; options: string[]; value: (a: Asset) => string }[] = [
    { key: "product", label: "Product", options: PRODUCTS.map((p) => p.key), value: (a) => a.product },
    { key: "channel", label: "Channel", options: CHANNELS.filter((c) => ASSETS.some((a) => a.channel === c)), value: (a) => a.channel },
    { key: "status", label: "Status", options: STATUSES, value: (a) => libraryStatus(a.stage) },
    { key: "affiliate", label: "Affiliate", options: AFFILIATE_OPTS, value: affiliateOf },
  ];

  return (
    <div className="lib">
      <div className="page-head lib-head">
        <h1>Library</h1>
        <span className="meta tnum">{ASSETS.length} assets</span>
      </div>

      <div className="lib-body">
        <aside className="lib-filters" aria-label="Filters">
          <div className="row" style={{ marginBottom: 8 }}>
            <h3>Filters</h3>
            <button
              type="button"
              className="link small"
              style={{ marginLeft: "auto" }}
              onClick={() => update((p) => ["product", "channel", "status", "affiliate", "from", "to"].forEach((k) => p.delete(k)))}
              disabled={!activeCount}
            >
              Clear all
            </button>
          </div>
          {groups.map((g) => (
            <fieldset key={g.key} className="lib-group">
              <legend className="label">{g.label}</legend>
              {g.options.map((o) => (
                <label key={o} className="check-row">
                  <input type="checkbox" className="check" checked={selected[g.key].includes(o)} onChange={() => toggle(g.key, o)} />
                  {o}
                  <span className="n">{ASSETS.filter((a) => match(a, g.key) && g.value(a) === o).length}</span>
                </label>
              ))}
            </fieldset>
          ))}
          <fieldset className="lib-group">
            <legend className="label">Updated</legend>
            <div className="lib-dates">
              <input className="input" type="date" aria-label="Updated from" max={to || undefined} value={from} onChange={(e) => update((p) => (e.target.value ? p.set("from", e.target.value) : p.delete("from")))} />
              <input className="input" type="date" aria-label="Updated to" min={from || undefined} value={to} onChange={(e) => update((p) => (e.target.value ? p.set("to", e.target.value) : p.delete("to")))} />
            </div>
          </fieldset>
        </aside>

        <section className="lib-results">
          <FilterInput
            value={q}
            onChange={setQ}
            inputClassName="lib-search"
            placeholder="Search by name or ID, or filter: approver:brennan submitter:me stage:published…"
          />
          <div className="lib-bar">
            <span className="tnum">
              {results.length} result{results.length === 1 ? "" : "s"}
              {selected.product.length ? ` · ${selected.product.join(", ")}` : ""}
            </span>
            <div className="lib-chips">
              {(Object.keys(selected) as FilterKey[]).flatMap((k) =>
                selected[k].map((v) => (
                  <button key={`${k}-${v}`} type="button" className="chip on" onClick={() => toggle(k, v)}>
                    {v} <X size={11} />
                  </button>
                )),
              )}
              {(from || to) && (
                <button type="button" className="chip on" onClick={() => update((p) => (p.delete("from"), p.delete("to")))}>
                  Updated {from ? fmtDate(from) : "…"} – {to ? fmtDate(to) : "now"} <X size={11} />
                </button>
              )}
            </div>
            <div className="row" style={{ marginLeft: "auto" }}>
              <div className="segmented" role="group" aria-label="Layout">
                <button type="button" aria-pressed={layout === "grid"} onClick={() => setLayout("grid")}>
                  <LayoutGrid size={13} /> Grid
                </button>
                <button type="button" aria-pressed={layout === "list"} onClick={() => setLayout("list")}>
                  <List size={13} /> List
                </button>
              </div>
              <select className="select" style={{ width: 150 }} value={sort} onChange={(e) => setSort(e.target.value as "updated" | "name")} aria-label="Sort">
                <option value="updated">Sort: Last updated</option>
                <option value="name">Sort: Name</option>
              </select>
            </div>
          </div>

          {layout === "grid" ? (
            <div className="lib-grid">
              {results.map((a) => (
                <button key={a.id} type="button" className={`card flush lib-card ${openId === a.id ? "selected" : ""}`} onClick={() => openDrawer(a)}>
                  <span className="lib-card-media">
                    <Thumb asset={a} className="lib-thumb" />
                  </span>
                  <div className="lib-card-body">
                    <div className="strong lib-card-title">{a.name}</div>
                    <div className="row">
                      <StagePill stage={a.stage} />
                      <Badge>v{a.version}</Badge>
                    </div>
                    <div className="small muted">Updated {a.updated}</div>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="card flush" style={{ overflowX: "auto" }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Asset</th>
                    <th>Product</th>
                    <th>Channel</th>
                    <th>Status</th>
                    <th>Owner</th>
                    <th>Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((a) => (
                    <tr key={a.id} className="clickable" onClick={() => openDrawer(a)}>
                      <td>
                        <div className="asset-cell">
                          <Thumb asset={a} className="sm" />
                          <div>
                            <div className="name">{a.name}</div>
                            <div className="meta">
                              {a.id} · v{a.version}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>{a.product}</td>
                      <td>{a.channel}</td>
                      <td>
                        <StagePill stage={a.stage} />
                      </td>
                      <td>
                        <Person userId={a.ownerId} />
                      </td>
                      <td>{a.updated}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {results.length === 0 && <p className="muted" style={{ padding: 40, textAlign: "center" }}>No assets match.</p>}
        </section>
      </div>

      {openAsset && <Drawer asset={openAsset} onClose={closeDrawer} />}
    </div>
  );
}

function Drawer({ asset, onClose }: { asset: Asset; onClose: () => void }) {
  const currentUser = useCurrentUser();
  const dir = useDirectory();
  const [tab, setTab] = useState<"details" | "versions" | "audit">("details");
  const [exported, setExported] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  const versions = versionsFor(asset);
  const product = PRODUCTS.find((p) => p.key === asset.product)?.full;

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={asset.name}>
        <div className="drawer-head">
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="label">
              {asset.product} · {asset.channel} · <span className="mono">{asset.id}</span>
            </div>
            <h2 style={{ margin: "4px 0 6px" }}>{asset.name}</h2>
            <div className="row">
              <StagePill stage={asset.stage} />
              <Badge>v{asset.version}</Badge>
            </div>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose} autoFocus>
            <X size={15} />
          </button>
        </div>
        <div className="tabs" role="tablist" style={{ padding: "0 16px", marginTop: 12 }}>
          <button type="button" role="tab" className="tab" aria-selected={tab === "details"} onClick={() => setTab("details")}>
            Details
          </button>
          <button type="button" role="tab" className="tab" aria-selected={tab === "versions"} onClick={() => setTab("versions")}>
            Versions <span className="n">{asset.version}</span>
          </button>
          <button type="button" role="tab" className="tab" aria-selected={tab === "audit"} onClick={() => setTab("audit")}>
            Audit trail
          </button>
        </div>
        <div className="drawer-body">
          {tab === "details" && (
            <>
              <Thumb asset={asset} className="lib-preview" />
              <dl className="kv" style={{ marginTop: 16 }}>
                <dt>Product</dt>
                <dd>{product}</dd>
                <dt>Channel</dt>
                <dd>{asset.channel}</dd>
                {asset.dueISO && (
                  <>
                    <dt>Due</dt>
                    <dd>
                      <DueTag iso={asset.dueISO} />
                    </dd>
                  </>
                )}
                <dt>Owner</dt>
                <dd>
                  <Person userId={asset.ownerId} />
                </dd>
                <dt>Affiliate</dt>
                <dd>{asset.affiliate ?? "None"}</dd>
                <dt>Current version</dt>
                <dd>
                  v{asset.version} · submitted {asset.updated}
                </dd>
                <dt>Risk tier</dt>
                <dd>
                  <RiskPill risk={asset.risk} />
                </dd>
                <dt>Promo dates</dt>
                <dd>
                  {asset.promo ? `${asset.promo.start} → ${asset.promo.end}` : "—"}
                  {asset.promoExpiring && <Pill tone="warn">Expiring</Pill>}
                </dd>
                <dt>Last updated</dt>
                <dd>{asset.updated}</dd>
              </dl>
            </>
          )}
          {tab === "versions" && (
            <ul className="events">
              {versions.map((v) => (
                <li key={v.version}>
                  <time>{v.date}</time>
                  <div>
                    <div className="row">
                      <Badge>v{v.version}</Badge>
                      <Pill tone={v.tone}>{v.outcome}</Pill>
                    </div>
                    <div style={{ marginTop: 3 }}>
                      <span className="actor">{v.by}</span> {v.summary && <span className="role">· {v.summary}</span>}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {tab === "audit" && (
            <ul className="events">
              {auditFor(asset).map((e, i) => (
                <li key={i}>
                  <time>{e.at}</time>
                  <div>
                    <span className="actor">{dir.get(e.actorId)?.name}</span>
                    <div className="row" style={{ marginTop: 2 }}>
                      <code>{e.action}</code>
                      {e.code && <code className="muted">{e.code}</code>}
                      {e.version && <Badge>v{e.version}</Badge>}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="drawer-foot">
          <Link href={`/assets/${asset.id}`} className="btn primary">
            Open in workspace
          </Link>
          {currentUser.can("audit.export") !== "off" && (
            <button type="button" className="btn" onClick={() => setExported(true)}>
              <Download size={13} /> {exported ? "Exported ✓" : "Export audit trail"}
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
