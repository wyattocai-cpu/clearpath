"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, FileText, Upload } from "lucide-react";
import { Pill, RiskPill } from "@/components/kit";
import { AFFILIATES, CHANNELS, PRODUCTS, type Product, checklistFor, getAsset, riskFor } from "@/lib/mock-data";

const CHANGE_TYPES = [
  { key: "new", title: "New asset", desc: "Full review" },
  { key: "material", title: "Material change", desc: "Rates, terms or offer changed" },
  { key: "minor", title: "Minor edit", desc: "Copy or layout only" },
  { key: "renewal", title: "Renewal", desc: "Same asset, new dates" },
];

const PLACEMENTS = ["Below headline", "Near CTA", "Footer", "Top of page"];

type DiscRow = { kind: string; text: string; placement: string };

function requiredDisclosures(product: Product | "", channel: string, affiliate: boolean): string[] {
  const kinds: string[] = [];
  if (product === "Credit card") kinds.push("APR disclosure", "Promo terms");
  if (product === "Personal loan") kinds.push("APR range", "Representative example");
  if (product === "Mortgage prequal") kinds.push("NMLS ID", "Equal housing", "Not a commitment to lend");
  if (affiliate) kinds.push("Paid relationship");
  if (channel === "Email") kinds.push("Unsubscribe");
  if (channel === "SMS") kinds.push("STOP opt-out");
  return kinds;
}

export function SubmitForm() {
  const router = useRouter();
  const params = useSearchParams();
  const base = getAsset(params.get("asset") ?? "");

  const [file, setFile] = useState<{ name: string; size: string } | null>(base ? { name: `${base.id.toLowerCase()}-v${base.version}.html`, size: "412 KB" } : null);
  const [product, setProduct] = useState<Product | "">(base?.product ?? "");
  const [channel, setChannel] = useState<string>(base?.channel ?? "");
  const [isAffiliate, setIsAffiliate] = useState(!!base?.affiliate);
  const [affiliate, setAffiliate] = useState<string>(base?.affiliate ?? "");
  const [promoStart, setPromoStart] = useState("");
  const [promoEnd, setPromoEnd] = useState("");
  const [changeType, setChangeType] = useState(base ? "material" : "");
  const [summary, setSummary] = useState("");
  const [disc, setDisc] = useState<Record<string, DiscRow>>({});
  const [notes, setNotes] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const kinds = requiredDisclosures(product, channel, isAffiliate);
  const groups = useMemo(() => (product ? checklistFor(product, channel, isAffiliate) : []), [product, channel, isAffiliate]);
  const checkCount = groups.reduce((n, g) => n + g.items.length, 0);
  const risk = product && changeType ? riskFor(product, changeType, isAffiliate) : null;

  const detailFields = [!!product, !!channel, !isAffiliate || !!affiliate, !!promoStart, !!promoEnd, !!changeType, !!summary.trim()];
  const detailsFilled = detailFields.filter(Boolean).length;
  const missingDisc = kinds.filter((k) => !disc[k]?.text.trim());
  const sections = [
    { id: "s-asset", label: "Asset", done: !!file },
    { id: "s-details", label: "Details", done: detailsFilled === 7 },
    { id: "s-disclosures", label: "Disclosures", done: kinds.length > 0 && missingDisc.length === 0 },
    { id: "s-review", label: "Review", done: false },
  ];
  const currentIdx = sections.findIndex((s) => !s.done);

  const missing: string[] = [];
  if (!file) missing.push("asset file");
  if (detailsFilled < 7) missing.push(`${7 - detailsFilled} detail${7 - detailsFilled > 1 ? "s" : ""}`);
  if (missingDisc.length) missing.push(missingDisc.map((k) => `${k.toLowerCase()} disclosure`).join(", "));
  const canSubmit = missing.length === 0;

  const flash = (m: string) => {
    setToast(m);
    window.setTimeout(() => setToast(null), 2400);
  };

  const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

  const updateDisc = (kind: string, patch: Partial<DiscRow>) =>
    setDisc((d) => ({ ...d, [kind]: { ...(d[kind] ?? { kind, text: "", placement: "Footer" }), ...patch } }));

  return (
    <div className="sub">
      <div className="sub-flow">
        <div className="page-head">
          <h1>{base ? `New version of ${base.name}` : "New submission"}</h1>
          <span className="meta">{base ? `${base.id} · will become v${base.version + 1}` : "Draft saved 2 min ago"}</span>
        </div>

        {/* 1 + 2: Asset & Details */}
        {!file ? (
          <>
            <button
              type="button"
              id="s-asset"
              className="sub-drop"
              onClick={() => setFile({ name: "spring-bt-email.html", size: "412 KB" })}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files[0];
                if (f) setFile({ name: f.name, size: `${Math.max(1, Math.round(f.size / 1024))} KB` });
              }}
            >
              <Upload size={22} />
              <span className="strong">Drop file or browse</span>
              <span className="small muted">PDF, PNG, JPG, HTML email · max 50 MB</span>
            </button>
            {renderDetails()}
          </>
        ) : (
          <div className="sub-top">
            <section id="s-asset" className="card sub-section">
              <SectionHead n={1} title="Asset" done />
              <div className="sub-thumb">
                <div className="sub-thumb-inner">
                  <div className="cr-brand">Clearpath</div>
                  <div className="cr-hero">
                    <div className="cr-headline" style={{ fontSize: 15 }}>0% intro APR on balance transfers for 15 months</div>
                    <div className="cr-cta">See if you’re pre-qualified</div>
                  </div>
                  <div className="cr-stats">
                    <div><div className="cr-stat">0%</div><div className="cr-stat-l">Intro APR</div></div>
                    <div><div className="cr-stat">$0</div><div className="cr-stat-l">Annual fee</div></div>
                    <div><div className="cr-stat">1.5%</div><div className="cr-stat-l">Cash back</div></div>
                  </div>
                </div>
              </div>
              <div className="row" style={{ marginTop: 10 }}>
                <FileText size={14} className="muted" />
                <span className="mono">{file.name}</span>
                <span className="muted small">{file.size}</span>
                <button type="button" className="btn sm" style={{ marginLeft: "auto" }} onClick={() => setFile(null)}>
                  Replace
                </button>
              </div>
            </section>
            {renderDetails()}
          </div>
        )}

        {/* Checklist preview strip */}
        <section className="card flush sub-strip" aria-live="polite">
          <div className="sub-strip-row">
            <span>
              <span className="label">Checklist</span>{" "}
              {product ? (
                <>
                  <strong className="tnum">{checkCount}</strong> checks will apply
                </>
              ) : (
                <span className="muted">Pick a product to see which checks apply</span>
              )}
            </span>
            <span>
              <span className="label">Risk</span> {risk ? <RiskPill risk={risk} /> : <span className="muted">—</span>}
            </span>
            <span>
              <span className="label">Disclosures</span> <strong className="tnum">{kinds.length}</strong> required
            </span>
            <button type="button" className="btn ghost sm" style={{ marginLeft: "auto" }} onClick={() => setExpanded(!expanded)} disabled={!product}>
              {expanded ? "Collapse" : "Expand"} {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>
          </div>
          {expanded && (
            <div className="sub-strip-body">
              {groups.map((g) => (
                <div key={g.regulation}>
                  <div className="row" style={{ marginBottom: 4 }}>
                    <h3>{g.regulation}</h3>
                    <span className="small muted">{g.name} · {g.items.length}</span>
                  </div>
                  <ul className="small">
                    {g.items.map((i) => (
                      <li key={i.code} className="row" style={{ padding: "2px 0" }}>
                        <span className="code mono muted">{i.code}</span> {i.title}
                        {i.blocker && <span className="tag blocker">Blocker</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 3: Disclosures */}
        <section id="s-disclosures" className="card sub-section">
          <SectionHead n={3} title="Disclosures" done={sections[2].done} current={currentIdx === 2} meta={kinds.length ? `${kinds.length - missingDisc.length} of ${kinds.length} added` : "Pick a product and channel first"} />
          {kinds.length === 0 && <p className="muted">Required disclosures depend on the product, channel and affiliate status.</p>}
          <ul className="sub-disc">
            {kinds.map((k) => {
              const row = disc[k];
              const present = !!row?.text.trim();
              return (
                <li key={k}>
                  <span className="strong">{k}</span>
                  <input className="input" placeholder={`Paste the ${k.toLowerCase()} text as it appears`} value={row?.text ?? ""} onChange={(e) => updateDisc(k, { text: e.target.value })} aria-label={`${k} text`} />
                  <select className="select" value={row?.placement ?? "Footer"} onChange={(e) => updateDisc(k, { placement: e.target.value })} aria-label={`${k} placement`}>
                    {PLACEMENTS.map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                  <Pill tone={present ? "pass" : "fail"}>{present ? "Present" : "Missing"}</Pill>
                </li>
              );
            })}
          </ul>
        </section>

        {/* 4: Review */}
        <section id="s-review" className="card sub-section">
          <SectionHead n={4} title="Review" current={currentIdx === 3} meta="Check before submitting" />
          <dl className="kv">
            <dt>Product</dt>
            <dd>{PRODUCTS.find((p) => p.key === product)?.full ?? <span className="muted">—</span>}</dd>
            <dt>Channel</dt>
            <dd>{channel || <span className="muted">—</span>}</dd>
            <dt>Affiliate</dt>
            <dd>{isAffiliate ? affiliate || <span className="muted">Not chosen</span> : "None (Clearpath only)"}</dd>
            <dt>Promo dates</dt>
            <dd className="tnum">{promoStart || promoEnd ? `${promoStart || "?"} → ${promoEnd || "?"}` : <span className="muted">—</span>}</dd>
            <dt>Change type</dt>
            <dd>{CHANGE_TYPES.find((c) => c.key === changeType)?.title ?? <span className="muted">—</span>}</dd>
            <dt>Risk tier</dt>
            <dd>{risk ? <RiskPill risk={risk} /> : <span className="muted">—</span>}</dd>
          </dl>
          <label className="field" style={{ marginTop: 16 }}>
            <span className="label">Notes for reviewers</span>
            <textarea className="textarea" placeholder="Anything reviewers should know: deadlines, context, prior approvals…" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
        </section>
      </div>

      {/* Progress column */}
      <aside className="sub-progress card" aria-label="Progress">
        <div className="label" style={{ marginBottom: 8 }}>Progress</div>
        <ol className="sub-steps">
          {sections.map((s, i) => (
            <li key={s.id}>
              <button type="button" className={`sub-step ${s.done ? "done" : ""} ${i === currentIdx ? "current" : ""}`} onClick={() => scrollTo(s.id)}>
                <span className="marker" aria-hidden>{s.done ? "✓" : ""}</span>
                {s.label}
              </button>
            </li>
          ))}
        </ol>
        <div className="sub-buttons">
          <button type="button" className="btn block" onClick={() => flash("Draft saved.")}>
            Save draft
          </button>
          <button
            type="button"
            className="btn primary block"
            disabled={!canSubmit}
            onClick={() => {
              flash("Submitted for review.");
              window.setTimeout(() => router.push("/"), 900);
            }}
          >
            Submit for review
          </button>
          {!canSubmit && <p className="hint">Missing: {missing.join(", ")}</p>}
        </div>
      </aside>

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );

  function renderDetails() {
    return (
      <section id="s-details" className="card sub-section">
        <SectionHead n={2} title="Details" done={sections[1].done} current={currentIdx === 1} meta={`${detailsFilled} of 7 filled`} />
        <div className="sub-grid">
          <label className="field">
            <span className="label">Product</span>
            <select className="select" value={product} onChange={(e) => setProduct(e.target.value as Product)}>
              <option value="">Choose product…</option>
              {PRODUCTS.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.full}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="label">Channel</span>
            <select className="select" value={channel} onChange={(e) => setChannel(e.target.value)}>
              <option value="">Choose channel…</option>
              {CHANNELS.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <div className="field full">
            <span className="label">Affiliate creative?</span>
            <div className="row">
              <button type="button" className="toggle-field" onClick={() => setIsAffiliate(!isAffiliate)}>
                <span className="toggle" role="switch" aria-checked={isAffiliate} />
                Yes, made by an affiliate
              </button>
              <select className="select" style={{ flex: 1 }} value={affiliate} onChange={(e) => setAffiliate(e.target.value)} disabled={!isAffiliate} aria-label="Affiliate">
                <option value="">Choose affiliate…</option>
                {AFFILIATES.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            </div>
            <span className="hint">Affiliate assets need a paid-relationship disclosure.</span>
          </div>
          <label className="field">
            <span className="label">Promo start</span>
            <input className="input" type="date" value={promoStart} onChange={(e) => setPromoStart(e.target.value)} />
          </label>
          <label className="field">
            <span className="label">Promo end</span>
            <input className="input" type="date" value={promoEnd} onChange={(e) => setPromoEnd(e.target.value)} />
            <span className="hint">You’ll be alerted 14 days before this date to pull the asset.</span>
          </label>
          <fieldset className="field full" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="label" style={{ marginBottom: 5 }}>Change type</legend>
            <div className="radio-cards">
              {CHANGE_TYPES.map((c) => (
                <label key={c.key} className="radio-card">
                  <input type="radio" name="changeType" value={c.key} checked={changeType === c.key} onChange={() => setChangeType(c.key)} />
                  <span className="title">{c.title}</span>
                  <span className="desc">{c.desc}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="field full">
            <span className="label">Change summary</span>
            <textarea className="textarea" placeholder="What is this asset, and what changed since the last version?" value={summary} onChange={(e) => setSummary(e.target.value)} />
          </label>
        </div>
      </section>
    );
  }
}

function SectionHead({ n, title, done, current, meta }: { n: number; title: string; done?: boolean; current?: boolean; meta?: string }) {
  return (
    <div className="sub-section-head">
      <span className={`sub-num ${done ? "done" : ""} ${current ? "current" : ""}`}>{done ? "✓" : n}</span>
      <h2>{title}</h2>
      {meta && <span className="small muted" style={{ marginLeft: "auto" }}>{meta}</span>}
    </div>
  );
}
