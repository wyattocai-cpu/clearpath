/**
 * Jira-style search: free text plus `field:value` terms.
 *
 *   approver:brennan stage:published
 *   submitter:me -stage:withdrawn
 *   product:"credit card" risk:high,standard
 *
 * Values are matched case-insensitively by "contains". A comma means OR, a
 * leading "-" negates the term, and quotes allow spaces.
 *
 * Wildcards: "*" matches any run of characters and "?" one character. A value
 * with a wildcard must match the whole field value (id:AST-20*, approver:*brennan);
 * free text with a wildcard must match a whole word (bal*, *back).
 */
import { daysUntil } from "@/lib/due";
import { CHANNELS, type Asset, type Stage, stageLabel } from "@/lib/domain";

export type QueryContext = {
  me: string;
  people: { id: string; name: string }[];
  /** Product category labels and affiliate names, from the database. */
  products: string[];
  affiliates: string[];
};

type Field = {
  key: string;
  aliases: string[];
  hint: string;
  values: (ctx: QueryContext) => string[];
  /** The asset's value(s) for this field, as display text. */
  get: (a: Asset, ctx: QueryContext) => (string | null)[];
  /** Field holds people: "me" and "none" are understood. */
  person?: boolean;
};

const STAGE_VALUES: Stage[] = ["submitted", "triage", "checklist", "revisions", "escalation", "principal", "locked", "published", "expired", "withdrawn"];

const personName = (id: string | null | undefined, ctx: QueryContext) => (id ? ctx.people.find((p) => p.id === id)?.name ?? null : null);
const peopleValues = (ctx: QueryContext) => ["me", "none", ...ctx.people.map((p) => p.name)];

export const FIELDS: Field[] = [
  { key: "submitter", aliases: ["submitted", "submittedby", "submitted_by"], hint: "Submitted the current version", values: peopleValues, get: (a, c) => [personName(a.submittedBy, c)], person: true },
  { key: "approver", aliases: ["approved", "approvedby", "approved_by", "signoff"], hint: "Gave final sign-off", values: peopleValues, get: (a, c) => [personName(a.approvedBy, c)], person: true },
  { key: "brand", aliases: ["brandapprover", "brand_approved_by"], hint: "Gave brand approval", values: peopleValues, get: (a, c) => [personName(a.brandApprovedBy, c)], person: true },
  { key: "assignee", aliases: ["assigned", "reviewer"], hint: "Currently assigned to", values: peopleValues, get: (a, c) => [personName(a.assigneeId, c)], person: true },
  { key: "owner", aliases: ["createdby"], hint: "Owns the asset", values: peopleValues, get: (a, c) => [personName(a.ownerId, c)], person: true },
  { key: "stage", aliases: ["status"], hint: "Workflow stage", values: () => STAGE_VALUES.map(stageLabel), get: (a) => [stageLabel(a.stage), a.stage] },
  { key: "product", aliases: [], hint: "Product", values: (c) => c.products, get: (a) => [a.product] },
  { key: "channel", aliases: [], hint: "Channel", values: () => [...CHANNELS], get: (a) => [a.channel] },
  { key: "risk", aliases: ["tier"], hint: "Risk tier", values: () => ["High", "Standard", "Low"], get: (a) => [a.risk] },
  { key: "affiliate", aliases: ["partner"], hint: "Affiliate partner", values: (c) => ["none", ...c.affiliates], get: (a) => [a.affiliate] },
  {
    key: "due",
    aliases: ["deadline"],
    hint: "Due date: overdue, today, this week, none",
    values: () => ["overdue", "today", "this week", "none"],
    get: (a) => {
      if (!a.dueISO) return [null];
      const d = daysUntil(a.dueISO);
      return [d < 0 ? "overdue" : null, d === 0 ? "today" : null, d <= 7 ? "this week" : null, a.due];
    },
  },
  { key: "resubmission", aliases: ["resubmitted", "resub"], hint: "A new version of an earlier submission", values: () => ["yes", "no"], get: (a) => [a.version > 1 ? "yes" : "no"] },
  { key: "nudged", aliases: ["nudge"], hint: "Nudged by the submitter", values: () => ["yes", "no"], get: (a) => [a.nudgedAt ? "yes" : "no"] },
  { key: "id", aliases: ["code"], hint: "Asset ID", values: () => [], get: (a) => [a.id] },
];

const FIELD_BY_NAME = new Map(FIELDS.flatMap((f) => [f.key, ...f.aliases].map((n) => [n, f] as const)));

export type Term = { field: Field; values: string[]; negate: boolean };
export type ParsedQuery = { terms: Term[]; text: string[]; unknown: string[] };

/** Split on whitespace, keeping quoted runs together. */
export function tokenize(q: string): string[] {
  return q.match(/-?[\w.]+:(?:"[^"]*"?|[^\s]*)|"[^"]*"?|\S+/g) ?? [];
}

const unquote = (s: string) => s.replace(/^"|"$/g, "");

export function parseQuery(q: string): ParsedQuery {
  const out: ParsedQuery = { terms: [], text: [], unknown: [] };
  for (const tok of tokenize(q)) {
    const m = tok.match(/^(-?)([\w.]+):(.*)$/);
    const field = m && FIELD_BY_NAME.get(m[2].toLowerCase());
    if (m && field) {
      const values = unquote(m[3])
        .split(",")
        .map((v) => unquote(v.trim()).toLowerCase())
        .filter(Boolean);
      if (values.length) out.terms.push({ field, values, negate: m[1] === "-" });
    } else if (m) {
      out.unknown.push(m[2]);
    } else {
      out.text.push(unquote(tok).toLowerCase());
    }
  }
  return out;
}

const hasWildcard = (v: string) => /[*?]/.test(v);
const globCache = new Map<string, RegExp>();
/** "*" → any characters, "?" → one character; anchored, case-insensitive. */
export function glob(pattern: string): RegExp {
  let re = globCache.get(pattern);
  if (!re) {
    const body = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
    re = new RegExp(`^${body}$`, "i");
    globCache.set(pattern, re);
  }
  return re;
}

/** Contains-match, or whole-value glob match when the value has a wildcard. */
function valueMatches(have: string, want: string): boolean {
  return hasWildcard(want) ? glob(want).test(have) : have.toLowerCase().includes(want);
}

function termMatches(t: Term, a: Asset, ctx: QueryContext): boolean {
  const have = t.field.get(a, ctx);
  const hit = t.values.some((v) => {
    if (t.field.person && v === "me") return have[0] === personName(ctx.me, ctx);
    if (v === "none" || v === "unassigned") return have.every((h) => !h);
    return have.some((h) => !!h && valueMatches(h, v));
  });
  return t.negate ? !hit : hit;
}

export function matchesQuery(a: Asset, q: ParsedQuery, ctx: QueryContext): boolean {
  if (!q.terms.every((t) => termMatches(t, a, ctx))) return false;
  if (!q.text.length) return true;
  const hay = `${a.name} ${a.id} ${a.headline} ${a.product} ${a.channel} ${a.affiliate ?? ""}`.toLowerCase();
  const words = hay.split(/[\s,·—–()"“”]+/).filter(Boolean);
  return q.text.every((w) => (hasWildcard(w) ? words.some((x) => glob(w).test(x)) : hay.includes(w)));
}

/* ---------------- Chips ---------------- */

export type Chip = { raw: string; label: string; value: string; negate: boolean };

/**
 * Split a query into finished field terms (shown as chips) and the text still being typed.
 * A term is finished once something follows it; unknown fields stay as text.
 */
export function splitChips(q: string): { chips: Chip[]; text: string } {
  const toks = tokenize(q);
  const trailing = /\s$/.test(q);
  const chips: Chip[] = [];
  const text: string[] = [];
  toks.forEach((tok, i) => {
    const last = i === toks.length - 1;
    const m = tok.match(/^(-?)([\w.]+):(.+)$/);
    const field = m && FIELD_BY_NAME.get(m[2].toLowerCase());
    const closed = !/^"[^"]*$/.test(m?.[3] ?? ""); // an open quote is still being typed
    const quotedDone = /^"[^"]*"$/.test(m?.[3] ?? ""); // a closed quote can't still be growing
    if (m && field && closed && (!last || trailing || quotedDone)) {
      const values = unquote(m[3]).split(",").map((v) => unquote(v.trim())).filter(Boolean);
      chips.push({ raw: tok, label: field.key, value: values.join(", "), negate: m[1] === "-" });
    } else {
      text.push(tok);
    }
  });
  // Keep a trailing space the user typed after free text, so the next word can start.
  const lastIsText = toks.length > 0 && text[text.length - 1] === toks[toks.length - 1];
  return { chips, text: text.join(" ") + (trailing && lastIsText ? " " : "") };
}

/** Rebuild the query string from chips and the typed text. */
export function joinChips(chips: Chip[], text: string): string {
  return chips.map((c) => `${c.raw} `).join("") + text;
}

/* ---------------- Suggestions ---------------- */

export type Suggestion = { label: string; hint?: string; insert: string };

/** Suggestions for the token ending at `cursor`: field names, or values once a field is typed. */
export function suggest(q: string, cursor: number, ctx: QueryContext): { from: number; items: Suggestion[] } {
  const before = q.slice(0, cursor);
  // Start of the current token (whitespace outside quotes).
  let from = 0;
  let inQuote = false;
  for (let i = 0; i < before.length; i++) {
    if (before[i] === '"') inQuote = !inQuote;
    else if (/\s/.test(before[i]) && !inQuote) from = i + 1;
  }
  const tok = before.slice(from);
  const m = tok.match(/^(-?)([\w.]+):(.*)$/);
  if (m) {
    const field = FIELD_BY_NAME.get(m[2].toLowerCase());
    if (!field) return { from, items: [] };
    // Comma lists: suggest for the last value only.
    const raw = m[3];
    const lastComma = raw.lastIndexOf(",");
    const head = lastComma >= 0 ? raw.slice(0, lastComma + 1) : "";
    const partial = unquote(raw.slice(lastComma + 1)).toLowerCase();
    const items = field
      .values(ctx)
      .filter((v) => (hasWildcard(partial) ? glob(`${partial}*`).test(v) : v.toLowerCase().includes(partial)) && v.toLowerCase() !== partial)
      .slice(0, 8)
      .map((v) => {
        const val = /\s/.test(v) ? `"${v}"` : v;
        return { label: v, insert: `${m[1]}${m[2]}:${head}${val} ` };
      });
    return { from, items };
  }
  const neg = tok.startsWith("-") ? "-" : "";
  const word = tok.replace(/^-/, "").toLowerCase();
  const items = FIELDS.filter((f) => !word || f.key.startsWith(word) || f.aliases.some((a) => a.startsWith(word)))
    .filter(() => word.length > 0 || tok === "")
    .slice(0, word ? 6 : FIELDS.length)
    .map((f) => ({ label: `${f.key}:`, hint: f.hint, insert: `${neg}${f.key}:` }));
  return { from, items };
}
