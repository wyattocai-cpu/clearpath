"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ChevronUp, FileText, Lightbulb, Sparkles, Upload } from "lucide-react";
import { Pill, RiskPill } from "@/components/kit";
import { useCurrentUser } from "@/components/user-context";
import { runAiPrecheck, type PrecheckItem } from "@/lib/actions/precheck";
import { finishSubmission, startSubmission } from "@/lib/actions/submit";
import { CHANNEL_FROM_DB, CHANNEL_TO_DB, PRODUCT_FROM_DB, type DbCategory, type DbChannel } from "@/lib/data/map";
import { CHANNELS, type Channel, type Risk } from "@/lib/domain";
import { createClient } from "@/lib/supabase/client";

type Kind = {
  id: string;
  name: string;
  default_text: string | null;
  applies_products: DbCategory[] | null;
  applies_channels: DbChannel[] | null;
  affiliate_only: boolean;
};
type Template = {
  regulation: string;
  name: string;
  applies_products: DbCategory[] | null;
  applies_channels: DbChannel[] | null;
  affiliate_only: boolean;
  items: { code: string; title: string; is_blocker: boolean }[];
};
export type SubmitRefData = {
  products: { id: string; name: string; category: DbCategory }[];
  affiliates: { id: string; name: string }[];
  kinds: Kind[];
  templates: Template[];
  /** Set for affiliate partners: their submissions always belong to their affiliate. */
  myAffiliateId: string | null;
  /** Approved common pitfalls, by checklist item code, most-seen first. */
  pitfalls: { id: string; code: string; title: string; guidance: string; example: string | null; seen: number }[];
  base: {
    id: string;
    code: string;
    title: string;
    product_id: string;
    channel: DbChannel;
    affiliate_id: string | null;
    promo_start: string | null;
    promo_end: string | null;
    version: number;
    ownerId: string;
    disclosures: { kind_id: string; text: string; placement: string }[];
    /** The previous version's details, carried into the new one. */
    changeType: ChangeType;
    summary: string;
    notes: string;
    dueDate: string | null;
    /** When changes were requested: the reviewer's note and the failing checks. */
    toFix: { note: string | null; by: string | null; items: { code: string; title: string; note: string | null }[] } | null;
  } | null;
};

const CHANGE_TYPES = [
  { key: "new", title: "New asset", desc: "Full review" },
  { key: "material", title: "Material change", desc: "Rates, terms or offer changed" },
  { key: "minor", title: "Minor edit", desc: "Copy or layout only" },
  { key: "renewal", title: "Renewal", desc: "Same asset, new dates" },
] as const;
type ChangeType = (typeof CHANGE_TYPES)[number]["key"];

const PLACEMENTS = [
  { key: "below_headline", label: "Below headline" },
  { key: "near_cta", label: "Near CTA" },
  { key: "footer", label: "Footer" },
  { key: "top_of_page", label: "Top of page" },
];

const ACCEPT: Record<string, string> = { "application/pdf": "PDF", "image/png": "PNG", "image/jpeg": "JPG", "text/html": "HTML" };
const MAX_BYTES = 50 * 1024 * 1024;

type DiscRow = { text: string; placement: string };

/** Same rule the database uses when it opens the review (asset_versions_after_insert). */
function startingRisk(category: DbCategory, change: ChangeType, affiliate: boolean): Risk {
  if (change === "minor" || change === "renewal") return affiliate ? "Standard" : "Low";
  if (category === "mortgage_prequal" || affiliate || change === "new") return "High";
  return "Standard";
}

function fmtSize(n: number) {
  return n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

async function sha256(file: File): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Each visit from a link starts a fresh form; only "Submit new version" (base set) is prefilled.
 * Next keeps visited pages alive (Activity), so without this key a new submission would reappear with
 * whatever was last typed, or a previous version's prefill. Back/forward still restores the draft.
 */
export function SubmitForm(props: { ref_: SubmitRefData }) {
  const { bfcacheId } = useRouter();
  return <SubmitFormInner key={`${bfcacheId}:${props.ref_.base?.id ?? "new"}`} {...props} />;
}

function SubmitFormInner({ ref_: ref }: { ref_: SubmitRefData }) {
  const router = useRouter();
  const base = ref.base;
  const lockedAffiliate = ref.myAffiliateId;
  const me = useCurrentUser();

  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [title, setTitle] = useState(base?.title ?? "");
  const [productId, setProductId] = useState(base?.product_id ?? "");
  const [channel, setChannel] = useState<Channel | "">(base ? CHANNEL_FROM_DB[base.channel] : "");
  const [isAffiliate, setIsAffiliate] = useState(!!lockedAffiliate || !!base?.affiliate_id);
  const [affiliateId, setAffiliateId] = useState(base?.affiliate_id ?? lockedAffiliate ?? "");
  const [promoStart, setPromoStart] = useState(base?.promo_start ?? "");
  const [promoEnd, setPromoEnd] = useState(base?.promo_end ?? "");
  // A new version starts from everything in the previous one except the file.
  const [changeType, setChangeType] = useState<ChangeType | "">(base ? (base.changeType === "new" ? "material" : base.changeType) : "new");
  const [summary, setSummary] = useState(base?.summary ?? "");
  const [disc, setDisc] = useState<Record<string, DiscRow>>(() =>
    Object.fromEntries((base?.disclosures ?? []).map((d) => [d.kind_id, { text: d.text, placement: d.placement }])),
  );
  const [notes, setNotes] = useState(base?.notes ?? "");
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  // Carry the due date into a new version unless it has already passed.
  const [dueDate, setDueDate] = useState(() => (base?.dueDate && base.dueDate >= today ? base.dueDate : ""));
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Kept across retries so a failed upload doesn't create a second asset. */
  const [createdAssetId, setCreatedAssetId] = useState<string | null>(null);
  /** The file as uploaded to the asset, so a retry doesn't upload it again. */
  const [uploaded, setUploaded] = useState<{ file: File; path: string; hash: string } | null>(null);
  /** The file in the submitter's drafts folder, where the AI check reads it. */
  const draftRef = useRef<{ file: File; path: string; hash: string } | null>(null);
  /** AI pre-check (new submissions only), for the inputs in `key`; flags must be fixed or overridden. */
  const [precheck, setPrecheck] = useState<{
    key: string;
    status: "running" | "done" | "skipped" | "error";
    id: string | null;
    results: PrecheckItem[];
    reason?: string;
  } | null>(null);
  const runSeq = useRef(0);
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  /** Disclosure text the AI found in the file, by kind; tagged "From file" while the field still matches. */
  const [aiFound, setAiFound] = useState<Record<string, string>>({});
  const [showPassed, setShowPassed] = useState(false);
  // Name, product, channel and affiliate are fixed once the draft asset exists (they decide the checklist).
  const identityLocked = !!base || !!createdAssetId;

  const previewUrl = useMemo(() => (file && file.type !== "application/pdf" ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => void (previewUrl && URL.revokeObjectURL(previewUrl)), [previewUrl]);

  const product = ref.products.find((p) => p.id === productId);
  const category = product?.category;
  const dbChannel = channel ? CHANNEL_TO_DB[channel] : undefined;
  const affiliateFlag = isAffiliate || channel === "Affiliate page";

  const applies = (x: { applies_products: DbCategory[] | null; applies_channels: DbChannel[] | null; affiliate_only: boolean }) =>
    !!category &&
    !!dbChannel &&
    (!x.applies_products || x.applies_products.includes(category)) &&
    (!x.applies_channels || x.applies_channels.includes(dbChannel)) &&
    (!x.affiliate_only || affiliateFlag);

  const kinds = ref.kinds.filter(applies);
  const groups = useMemo(() => ref.templates.filter(applies), [ref.templates, category, dbChannel, affiliateFlag]); // eslint-disable-line react-hooks/exhaustive-deps
  const checkCount = groups.reduce((n, g) => n + g.items.length, 0);
  const risk = category && changeType ? startingRisk(category, changeType, affiliateFlag) : null;

  const detailFields = [!!title.trim(), !!productId, !!channel, !isAffiliate || !!affiliateId, !!changeType];
  const detailsTotal = detailFields.length;
  const detailsFilled = detailFields.filter(Boolean).length;
  const missingDisc = kinds.filter((k) => !disc[k.id]?.text.trim());

  // The AI check runs by itself for new submissions once the file and the inputs that pick the checklist are set.
  const checkReady = !base && !!file && !!product && !!dbChannel && (!isAffiliate || !!affiliateId);
  const checkKey = checkReady
    ? [file.name, file.size, file.lastModified, productId, dbChannel, isAffiliate ? affiliateId : "", promoStart, promoEnd].join("|")
    : null;
  const check = precheck && precheck.key === checkKey ? precheck : null;
  const checkPending = checkReady && (!check || check.status === "running");
  const flags = check?.status === "done" ? check.results.filter((r) => r.verdict === "flagged") : [];
  const unresolved = flags.filter((f) => !overrides[f.code]?.trim());

  const sections = [
    { id: "s-asset", label: "Asset", done: !!file },
    { id: "s-details", label: "Details", done: detailsFilled === detailsTotal },
    ...(base ? [] : [{ id: "s-ai", label: "AI check", done: !!check && check.status !== "running" && unresolved.length === 0 }]),
    { id: "s-disclosures", label: "Disclosures", done: !!category && !!dbChannel },
    { id: "s-review", label: "Review", done: false },
  ];
  const currentIdx = sections.findIndex((s) => !s.done);

  const missing: string[] = [];
  if (!file) missing.push("asset file");
  if (detailsFilled < detailsTotal) missing.push(`${detailsTotal - detailsFilled} detail${detailsTotal - detailsFilled > 1 ? "s" : ""}`);
  if (promoStart && promoEnd && promoEnd < promoStart) missing.push("promo end after start");
  if (dueDate && dueDate < today) missing.push("a due date that isn’t in the past");
  if (checkPending) missing.push("the AI check to finish");
  if (unresolved.length) missing.push(`a reason for ${unresolved.length} AI flag${unresolved.length > 1 ? "s" : ""} (or replace the file)`);
  const canSubmit = missing.length === 0 && !busy;

  const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

  const pickFile = (f: File | undefined) => {
    if (!f) return;
    if (!(f.type in ACCEPT)) return setFileError("Use a PDF, PNG, JPG or HTML file.");
    if (f.size > MAX_BYTES) return setFileError("Files can be up to 50 MB.");
    setFileError(null);
    setFile(f);
    setOverrides({});
  };

  const updateDisc = (kindId: string, patch: Partial<DiscRow>) =>
    setDisc((d) => ({ ...d, [kindId]: { ...(d[kindId] ?? { text: "", placement: "footer" }), ...patch } }));

  /** Upload the file to the drafts folder (once per file) and have the server check it. */
  const runCheck = async (key: string) => {
    if (!file || !product || !dbChannel) return;
    const seq = ++runSeq.current;
    const set = (v: NonNullable<typeof precheck>) => seq === runSeq.current && setPrecheck(v);
    set({ key, status: "running", id: null, results: [] });
    try {
      let d = draftRef.current?.file === file ? draftRef.current : null;
      if (!d) {
        const hash = await sha256(file);
        const safe = file.name.replace(/[^\w.-]+/g, "-").slice(-80);
        const path = `drafts/${me.id}/${crypto.randomUUID().slice(0, 8)}-${safe}`;
        const { error: upErr } = await createClient().storage.from("asset-files").upload(path, file, { contentType: file.type, upsert: false });
        if (upErr) throw new Error(`Couldn’t upload the file for the AI check: ${upErr.message}`);
        d = { file, path, hash };
        draftRef.current = d;
      }
      const out = await runAiPrecheck({
        draftPath: d.path,
        contentHash: d.hash,
        mimeType: file.type,
        title,
        productId: product.id,
        channel: dbChannel,
        affiliateId: isAffiliate ? affiliateId || null : null,
        promoStart: promoStart || null,
        promoEnd: promoEnd || null,
      });
      if (seq !== runSeq.current) return;
      if (!out.ok) return set({ key, status: "error", id: null, results: [], reason: out.error });
      if (out.status !== "done") return set({ key, status: out.status, id: out.precheckId, results: [], reason: out.reason });
      set({ key, status: "done", id: out.precheckId, results: out.results });
      // Fill in disclosures the AI found, without touching anything the submitter typed.
      const found = out.disclosures;
      setDisc((prev) => {
        const next = { ...prev };
        for (const f of found) if (!next[f.kindId]?.text.trim()) next[f.kindId] = { text: f.text, placement: f.placement };
        return next;
      });
      setAiFound(Object.fromEntries(found.map((f) => [f.kindId, f.text])));
    } catch (e) {
      set({ key, status: "error", id: null, results: [], reason: e instanceof Error ? e.message : "The AI check failed." });
    }
  };

  // Start (or restart) the check shortly after its inputs settle.
  useEffect(() => {
    if (!checkKey) return;
    const t = setTimeout(() => void runCheck(checkKey), 700);
    return () => clearTimeout(t);
  }, [checkKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    if (!file || !product || !dbChannel || !changeType) return;
    setError(null);
    try {
      // 1. Create the asset (or update promo dates on an existing one).
      setBusy("Creating the submission…");
      let assetId = base?.id ?? createdAssetId;
      const started = await startSubmission({
        assetId: assetId ?? undefined,
        title,
        productId: product.id,
        channel: dbChannel,
        affiliateId: isAffiliate ? affiliateId || null : null,
        promoStart: promoStart || null,
        promoEnd: promoEnd || null,
      });
      if (!started.ok) throw new Error(started.error);
      assetId = started.assetId;
      if (!base) setCreatedAssetId(assetId);

      // 2. Upload the file into the asset's folder, with its fingerprint (once per file).
      let up = uploaded?.file === file ? uploaded : null;
      if (!up) {
        setBusy("Uploading the file…");
        const hash = draftRef.current?.file === file ? draftRef.current.hash : await sha256(file);
        const safe = file.name.replace(/[^\w.-]+/g, "-").slice(-80);
        const path = `${assetId}/${crypto.randomUUID().slice(0, 8)}-${safe}`;
        const { error: upErr } = await createClient().storage.from("asset-files").upload(path, file, { contentType: file.type, upsert: false });
        if (upErr) throw new Error(`Upload failed: ${upErr.message}`);
        up = { file, path, hash };
        setUploaded(up);
      }
      const { path, hash } = up;
      const discRows = kinds.map((k) => ({ kindId: k.id, text: disc[k.id]?.text ?? "", placement: disc[k.id]?.placement ?? "footer" }));


      // 3. Record the version and its disclosures; the database opens the review.
      setBusy("Opening the review…");
      const done = await finishSubmission({
        assetId,
        storagePath: path,
        fileName: file.name,
        mimeType: file.type,
        fileSize: file.size,
        contentHash: hash,
        changeType,
        summary,
        notes,
        dueDate: dueDate || null,
        disclosures: discRows,
        precheckId: check?.id ?? null,
        overrides: Object.fromEntries(flags.map((f) => [f.code, overrides[f.code]?.trim() ?? ""])),
      });
      if (!done.ok) throw new Error(done.error);
      // The draft copy was only for the AI check.
      if (draftRef.current) void createClient().storage.from("asset-files").remove([draftRef.current.path]);
      router.push(`/assets/${done.code}?submitted=1`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setBusy(null);
    }
  };

  const productLabel = (p: { name: string; category: DbCategory }) => `${PRODUCT_FROM_DB[p.category]} — ${p.name}`;

  return (
    <div className="sub-page">
      <div className="sub-flow">
        <div className="page-head">
          <h1>{base ? `New version of ${base.title}` : "New submission"}</h1>
          {base && <span className="meta">{`${base.code} · will become v${base.version + 1}`}</span>}
        </div>

        <PitfallTips pitfalls={ref.pitfalls} groups={groups} narrowed={!!category && !!dbChannel} />

        {base?.toFix && (base.toFix.note || base.toFix.items.length > 0) && (
          <section className="card sub-tofix" aria-label="What to fix">
            <div className="row">
              <span className="label">To fix in this version</span>
              {base.toFix.by && <span className="small muted">Requested by {base.toFix.by}</span>}
            </div>
            {base.toFix.note && <blockquote className="revision-note">{base.toFix.note}</blockquote>}
            {base.toFix.items.length > 0 && (
              <ul className="sub-tofix-list">
                {base.toFix.items.map((i) => (
                  <li key={i.code}>
                    <span className="tag blocker">Failed</span>
                    <div>
                      <span className="strong">{i.title}</span> <span className="code mono muted small">{i.code}</span>
                      {i.note && <div className="small muted">{i.note}</div>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {/* 1 + 2: Asset & Details */}
        {!file ? (
          <>
            <label
              id="s-asset"
              className="sub-drop"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                pickFile(e.dataTransfer.files[0]);
              }}
            >
              <input type="file" className="sr-only" accept={Object.keys(ACCEPT).join(",")} onChange={(e) => pickFile(e.target.files?.[0])} />
              <Upload size={22} />
              <span className="strong">Drop a file or browse <Req /></span>
              <span className="small muted">PDF, PNG, JPG or HTML email · max 50 MB</span>
              {fileError && <span className="small" style={{ color: "var(--status-fail)" }}>{fileError}</span>}
            </label>
            {renderDetails()}
          </>
        ) : (
          <div className="sub-top">
            <section id="s-asset" className="card sub-section">
              <SectionHead n={1} title="Asset" done />
              <div className="sub-thumb">
                {file.type.startsWith("image/") && previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={previewUrl} alt="" className="sub-file-preview" />
                ) : file.type === "text/html" && previewUrl ? (
                  <iframe src={previewUrl} title="HTML preview" sandbox="" className="sub-file-preview" />
                ) : (
                  <div className="sub-file-icon">
                    <FileText size={32} className="muted" />
                    <span className="small muted">{ACCEPT[file.type]} file</span>
                  </div>
                )}
              </div>
              <div className="row" style={{ marginTop: 10 }}>
                <FileText size={14} className="muted" />
                <span className="mono" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{file.name}</span>
                <span className="muted small">{fmtSize(file.size)}</span>
                <button type="button" className="btn sm" style={{ marginLeft: "auto" }} onClick={() => {
                    setFile(null);
                    setOverrides({});
                  }} disabled={!!busy}>
                  Replace
                </button>
              </div>
            </section>
            {renderDetails()}
          </div>
        )}

        {/* AI pre-check (new submissions): runs by itself once the file, product and channel are set */}
        {!base && checkReady && (
          <section id="s-ai" className="card sub-section ai-check" aria-live="polite">
            <div className="sub-section-head">
              <span className={`ai-check-icon ${checkPending ? "busy" : ""}`} aria-hidden>
                <Sparkles size={14} />
              </span>
              <h2>AI check</h2>
              <span className="small muted" style={{ marginLeft: "auto" }}>
                {checkPending
                  ? "Checking…"
                  : check?.status === "done"
                    ? flags.length
                      ? `${flags.length} flagged of ${check.results.length}`
                      : `Nothing flagged in ${check.results.length} items`
                    : check?.status === "skipped"
                      ? "Skipped"
                      : "Didn’t run"}
              </span>
            </div>
            {checkPending ? (
              <p className="small muted ai-check-intro">
                Checking your file against {checkCount} checklist items. This usually takes 15–30 seconds; keep filling in the form.
              </p>
            ) : check && check.status !== "done" ? (
              <p className="small muted ai-check-intro">
                {check.reason} {check.status === "error" ? "You can still submit; a reviewer will check everything." : ""}
              </p>
            ) : check ? (
              <>
                <p className="small muted ai-check-intro">
                  {flags.length
                    ? "Fix these and replace the file, or override any you think the AI got wrong. Your reason goes to the reviewer, and a person reviews every item either way."
                    : "Nothing to fix. A reviewer still checks every item."}
                </p>
                {flags.length > 0 && (
                  <ul className="ai-flags">
                    {flags.map((f) => (
                      <li key={f.code}>
                        <div className="ai-flag-head">
                          <span className="tag fail">Flagged</span>
                          <span className="strong">{f.title}</span>
                          <span className="code mono muted small">{f.code}</span>
                          {f.isBlocker && <span className="tag blocker">Blocker</span>}
                        </div>
                        <p className="ai-finding">{f.finding}</p>
                        <label className="field">
                          <span className="label">Override reason <Req /></span>
                          <input
                            className="input"
                            value={overrides[f.code] ?? ""}
                            onChange={(e) => setOverrides((o) => ({ ...o, [f.code]: e.target.value }))}
                            placeholder="Why is this fine as it is?"
                          />
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
                <button type="button" className="btn ghost sm" onClick={() => setShowPassed(!showPassed)}>
                  {showPassed ? "Hide" : "Show"} the other {check.results.length - flags.length} {showPassed ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                </button>
                {showPassed && (
                  <ul className="ai-others small">
                    {check.results
                      .filter((r) => r.verdict !== "flagged")
                      .map((r) => (
                        <li key={r.code}>
                          <span className={`tag ${r.verdict === "ok" ? "pass" : ""}`}>{r.verdict === "ok" ? "Looks OK" : "Can’t tell"}</span>
                          <span>
                            <span className="strong">{r.title}</span> <span className="code mono muted">{r.code}</span>
                            {r.finding && <span className="muted"> · {r.finding}</span>}
                          </span>
                        </li>
                      ))}
                  </ul>
                )}
              </>
            ) : null}
          </section>
        )}

        {/* Checklist preview strip */}
        <section className="card flush sub-strip" aria-live="polite">
          <div className="sub-strip-row">
            <span>
              <span className="label">Checklist</span>{" "}
              {category && dbChannel ? (
                <>
                  <strong className="tnum">{checkCount}</strong> checks will apply
                </>
              ) : (
                <span className="muted">Pick a product and channel to see which checks apply</span>
              )}
            </span>
            <span>
              <span className="label">Risk</span> {risk ? <RiskPill risk={risk} /> : <span className="muted">—</span>}
            </span>
            <span>
              <span className="label">Disclosures</span> <strong className="tnum">{kinds.length}</strong> expected
            </span>
            <button type="button" className="btn ghost sm" style={{ marginLeft: "auto" }} onClick={() => setExpanded(!expanded)} disabled={!groups.length}>
              {expanded ? "Collapse" : "Expand"} {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>
          </div>
          {expanded && (
            <div className="sub-strip-body">
              {groups.map((g) => (
                <div key={g.regulation}>
                  <div className="row" style={{ marginBottom: 4 }}>
                    <h3>{g.regulation}</h3>
                    <span className="small muted">
                      {g.name} · {g.items.length}
                    </span>
                  </div>
                  <ul className="small">
                    {g.items.map((i) => (
                      <li key={i.code} className="row" style={{ padding: "2px 0" }}>
                        <span className="code mono muted">{i.code}</span> {i.title}
                        {i.is_blocker && <span className="tag blocker">Blocker</span>}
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
          <SectionHead
            n={3}
            title="Disclosures"
            done={sections[2].done}
            current={currentIdx === 2}
            meta={kinds.length ? `${kinds.length - missingDisc.length} of ${kinds.length} listed` : category && dbChannel ? "None expected" : "Pick a product and channel first"}
          />
          {kinds.length === 0 ? (
            <p className="muted">Expected disclosures depend on the product, channel and affiliate status.</p>
          ) : (
            <p className="small muted" style={{ marginTop: 0 }}>
              Disclosures this kind of asset usually needs. List how each appears so reviewers can find it{!base ? "; the AI check fills in any it finds in your file" : ""}.
            </p>
          )}
          <ul className="sub-disc">
            {kinds.map((k) => {
              const row = disc[k.id];
              const present = !!row?.text.trim();
              return (
                <li key={k.id}>
                  <span className="strong">{k.name}</span>
                  <input
                    className="input"
                    placeholder={k.default_text ? `e.g. ${k.default_text}` : `Paste the ${k.name.toLowerCase()} text as it appears`}
                    value={row?.text ?? ""}
                    onChange={(e) => updateDisc(k.id, { text: e.target.value })}
                    aria-label={`${k.name} text`}
                  />
                  <select className="select" value={row?.placement ?? "footer"} onChange={(e) => updateDisc(k.id, { placement: e.target.value })} aria-label={`${k.name} placement`}>
                    {PLACEMENTS.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                  {present && aiFound[k.id] === row?.text ? (
                    <span className="tag ai" title="Found in your file by the AI check. Edit it if it’s wrong.">
                      <Sparkles size={9} aria-hidden /> From file
                    </span>
                  ) : (
                    <Pill tone={present ? "pass" : "plain"}>{present ? "Listed" : "Not listed"}</Pill>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        {/* 4: Review */}
        <section id="s-review" className="card sub-section">
          <SectionHead n={4} title="Review" current={currentIdx === 3} meta="Check before submitting" />
          <dl className="kv">
            <dt>Name</dt>
            <dd>{title || <span className="muted">—</span>}</dd>
            <dt>Product</dt>
            <dd>{product ? productLabel(product) : <span className="muted">—</span>}</dd>
            <dt>Channel</dt>
            <dd>{channel || <span className="muted">—</span>}</dd>
            <dt>Affiliate</dt>
            <dd>{isAffiliate ? ref.affiliates.find((a) => a.id === affiliateId)?.name ?? <span className="muted">Not chosen</span> : "None (Clearpath only)"}</dd>
            <dt>Needed by</dt>
            <dd className="tnum">{dueDate || <span className="muted">No date</span>}</dd>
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
        <div className="label" style={{ marginBottom: 8 }}>
          Progress
        </div>
        <ol className="sub-steps">
          {sections.map((s, i) => (
            <li key={s.id}>
              <button type="button" className={`sub-step ${s.done ? "done" : ""} ${i === currentIdx ? "current" : ""}`} onClick={() => scrollTo(s.id)}>
                <span className="marker" aria-hidden>
                  {s.done && <Check size={11} strokeWidth={3} />}
                </span>
                {s.label}
              </button>
            </li>
          ))}
        </ol>
        <div className="sub-buttons">
          <button type="button" className="btn primary block" disabled={!canSubmit} onClick={submit}>
            {busy ??
              (base
                ? `Submit v${base.version + 1} for review`
                : checkPending
                  ? "Waiting for the AI check…"
                  : flags.length
                    ? `Submit with ${flags.length} override${flags.length > 1 ? "s" : ""}`
                    : "Submit for review")}
          </button>
          {!canSubmit && !busy && <p className="hint">Missing: {missing.join(", ")}</p>}
          {error && (
            <p className="hint" role="alert" style={{ color: "var(--status-fail)" }}>
              {error}
            </p>
          )}
        </div>
      </aside>
    </div>
  );

  function renderDetails() {
    return (
      <section id="s-details" className="card sub-section">
        <SectionHead n={2} title="Details" done={sections[1].done} current={currentIdx === 1} meta={`${detailsFilled} of ${detailsTotal} filled`} />
        <div className="sub-grid">
          <label className="field full">
            <span className="label">Asset name <Req /></span>
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Spring balance transfer email" disabled={identityLocked} />
            {base && <span className="hint">Everything is carried over from v{base.version}. Upload the new file and update what changed.</span>}
            {!base && createdAssetId && <span className="hint">Name, product, channel and affiliate are set now that the draft exists.</span>}
          </label>
          <label className="field">
            <span className="label">Product <Req /></span>
            <select className="select" value={productId} onChange={(e) => setProductId(e.target.value)} disabled={identityLocked}>
              <option value="">Choose product…</option>
              {ref.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {productLabel(p)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="label">Channel <Req /></span>
            <select className="select" value={channel} onChange={(e) => setChannel(e.target.value as Channel)} disabled={identityLocked}>
              <option value="">Choose channel…</option>
              {CHANNELS.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <div className="field full">
            <span className="label">Affiliate creative?</span>
            <div className="row">
              <button type="button" className="toggle-field" onClick={() => setIsAffiliate(!isAffiliate)} disabled={!!lockedAffiliate || identityLocked}>
                <span className="toggle" role="switch" aria-checked={isAffiliate} />
                Yes, made by an affiliate
              </button>
              <select
                className="select"
                style={{ flex: 1 }}
                value={affiliateId}
                onChange={(e) => setAffiliateId(e.target.value)}
                disabled={!isAffiliate || !!lockedAffiliate || identityLocked}
                aria-label="Affiliate"
              >
                <option value="">Choose affiliate…</option>
                {ref.affiliates.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <span className="hint">
              {lockedAffiliate ? "Your submissions are filed under your affiliate." : "Affiliate assets need a paid-relationship disclosure."}
            </span>
          </div>
          <label className="field">
            <span className="label">Promo start</span>
            <input className="input" type="date" value={promoStart} onChange={(e) => setPromoStart(e.target.value)} />
          </label>
          <label className="field">
            <span className="label">Promo end</span>
            <input className="input" type="date" value={promoEnd} min={promoStart || undefined} onChange={(e) => setPromoEnd(e.target.value)} />
            <span className="hint">You’ll be alerted 14 days before this date to pull the asset.</span>
          </label>
          <label className="field">
            <span className="label">
              Needed by
            </span>
            <input className="input" type="date" value={dueDate} min={today} onChange={(e) => setDueDate(e.target.value)} />
            <span className="hint">For launches or campaigns with a fixed date. Reviewers see it as the due date.</span>
          </label>
          <div className="field" aria-hidden />
          <fieldset className="field full" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="label" style={{ marginBottom: 5 }}>
              Change type <Req />
            </legend>
            <div className="radio-cards">
              {CHANGE_TYPES.filter((c) => (base ? c.key !== "new" : c.key === "new")).map((c) => (
                <label key={c.key} className="radio-card">
                  <input type="radio" name="changeType" value={c.key} checked={changeType === c.key} onChange={() => setChangeType(c.key)} />
                  <span className="title">{c.title}</span>
                  <span className="desc">{c.desc}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="field full">
            <span className="label">
              {base ? "What changed?" : "Summary"}
            </span>
            <textarea
              className="textarea"
              placeholder={base ? "What did you change since the last version? Mention the reviewer comments you addressed." : "What is this asset and where will it run?"}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
            />
          </label>
        </div>
      </section>
    );
  }
}

function SectionHead({ n, title, done, current, meta }: { n: number; title: string; done?: boolean; current?: boolean; meta?: string }) {
  return (
    <div className="sub-section-head">
      <span className={`sub-num ${done ? "done" : ""} ${current ? "current" : ""}`}>{done ? <Check size={12} strokeWidth={3} aria-label="Done" /> : n}</span>
      <h2>{title}</h2>
      {meta && (
        <span className="small muted" style={{ marginLeft: "auto" }}>
          {meta}
        </span>
      )}
    </div>
  );
}

/** Marks a required field. */
function Req() {
  return (
    <span className="req" aria-label="required" title="Required">
      *
    </span>
  );
}

/** A quiet invitation to read the mistakes reviewers keep catching; expands in place. */
function PitfallTips({ pitfalls, groups, narrowed }: { pitfalls: SubmitRefData["pitfalls"]; groups: Template[]; narrowed: boolean }) {
  const [open, setOpen] = useState(false);
  if (!pitfalls.length) return null;
  // Once product and channel are picked, only the pitfalls for checklist items that apply.
  const titles = new Map(groups.flatMap((g) => g.items.map((i) => [i.code, i.title] as const)));
  const shown = narrowed ? pitfalls.filter((p) => titles.has(p.code)) : pitfalls;
  const byItem = new Map<string, typeof shown>();
  for (const p of shown) byItem.set(p.code, [...(byItem.get(p.code) ?? []), p]);
  return (
    <section className="sub-pitfalls" aria-label="Common pitfalls">
      <div className="row">
        <Lightbulb size={14} className="muted" aria-hidden />
        <span className="muted small">Reviewers often catch the same few mistakes.</span>
        <button type="button" className="link small" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Hide common pitfalls" : `See common pitfalls${shown.length ? ` (${shown.length})` : ""}`}
          {open ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
        </button>
      </div>
      {open && (
        <div className="sub-pitfalls-body">
          {shown.length === 0 ? (
            <p className="small muted">None for this product and channel yet.</p>
          ) : (
            [...byItem].map(([code, list]) => (
              <div key={code}>
                <div className="label">
                  {titles.get(code) ?? code} <span className="mono">{code}</span>
                </div>
                <ul>
                  {list.map((p) => (
                    <li key={p.id}>
                      <span className="strong">{p.title}.</span> {p.guidance}
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
          {!narrowed && <p className="small muted">Pick a product and channel to see only the ones that apply.</p>}
        </div>
      )}
    </section>
  );
}
