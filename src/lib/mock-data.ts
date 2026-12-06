/**
 * Mock data for the wireframe pass. No backend yet: every page reads from here.
 * Replace with Supabase queries once the schema lands.
 */

/* ---------- Roles & users ---------- */

export type RoleKey = "SUB" | "AFF" | "REV" | "LEG" | "PRN" | "BRD" | "ADM";

export const ROLES: { key: RoleKey; name: string; short: string }[] = [
  { key: "SUB", name: "Submitter", short: "Submitter" },
  { key: "AFF", name: "Affiliate partner", short: "Affiliate partner" },
  { key: "REV", name: "Reviewer", short: "Reviewer" },
  { key: "LEG", name: "Legal counsel", short: "Legal counsel" },
  { key: "PRN", name: "Principal reviewer", short: "Principal" },
  { key: "BRD", name: "Brand / design rep", short: "Brand / design" },
  { key: "ADM", name: "Admin", short: "Admin" },
];

export type User = {
  id: string;
  name: string;
  email: string;
  roles: RoleKey[];
  lastActive: string;
  active: boolean;
};

export const USERS: User[] = [
  { id: "u-ml", name: "Marcus Lee", email: "marcus.lee@clearpath.example", roles: ["REV"], lastActive: "Now", active: true },
  { id: "u-pn", name: "Priya Nair", email: "priya.nair@clearpath.example", roles: ["REV"], lastActive: "12 min ago", active: true },
  { id: "u-er", name: "Elena Ruiz", email: "elena.ruiz@clearpath.example", roles: ["REV"], lastActive: "Yesterday", active: true },
  { id: "u-ro", name: "R. Okafor", email: "r.okafor@clearpath.example", roles: ["LEG"], lastActive: "1 h ago", active: true },
  { id: "u-ab", name: "A. Brennan", email: "a.brennan@clearpath.example", roles: ["PRN"], lastActive: "3 h ago", active: true },
  { id: "u-sc", name: "Sam Chen", email: "sam.chen@clearpath.example", roles: ["BRD"], lastActive: "Today", active: true },
  { id: "u-jo", name: "Jules Ortiz", email: "jules.ortiz@clearpath.example", roles: ["ADM"], lastActive: "2 Dec", active: true },
  { id: "u-dw", name: "Dana Whitfield", email: "dana.whitfield@clearpath.example", roles: ["SUB"], lastActive: "25 min ago", active: true },
  { id: "u-tr", name: "Tom Reyes", email: "tom.reyes@clearpath.example", roles: ["SUB"], lastActive: "Today", active: true },
  { id: "u-hl", name: "Hannah Lowe", email: "hannah.lowe@clearpath.example", roles: ["SUB"], lastActive: "Yesterday", active: true },
  { id: "u-np", name: "Nina Patel", email: "nina.patel@clearpath.example", roles: ["SUB"], lastActive: "3 Dec", active: true },
  { id: "u-oh", name: "Omar Haddad", email: "omar.haddad@clearpath.example", roles: ["SUB"], lastActive: "28 Nov", active: false },
  { id: "u-kl", name: "Kate Lin", email: "kate@lendcompare.example", roles: ["AFF"], lastActive: "Today", active: true },
  { id: "u-im", name: "Ivy Moss", email: "ivy@lendcompare.example", roles: ["AFF"], lastActive: "1 Dec", active: true },
  { id: "u-bf", name: "Ben Ford", email: "ben@cardscout.example", roles: ["AFF"], lastActive: "4 Dec", active: true },
];

export const CURRENT_USER_ID = "u-ml";

export function getUser(id: string | null | undefined): User | undefined {
  return id ? USERS.find((u) => u.id === id) : undefined;
}

export function initials(name: string): string {
  return name
    .replace(/\./g, "")
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export function roleName(key: RoleKey): string {
  return ROLES.find((r) => r.key === key)?.name ?? key;
}

/* ---------- Products, channels, affiliates ---------- */

export type Product = "Credit card" | "Personal loan" | "Mortgage prequal";
export const PRODUCTS: { key: Product; full: string }[] = [
  { key: "Credit card", full: "Credit card — Clearpath Rewards" },
  { key: "Personal loan", full: "Personal loan — Clearpath Flex" },
  { key: "Mortgage prequal", full: "Mortgage prequal — California" },
];

export const CHANNELS = ["Email", "Display", "Social", "Web", "SMS", "Affiliate page", "Direct mail", "Video"] as const;
export type Channel = (typeof CHANNELS)[number];

export const AFFILIATES = ["LendCompare", "CardScout"] as const;

/* ---------- Workflow ---------- */

export type Stage =
  | "submitted"
  | "triage"
  | "checklist"
  | "revisions"
  | "escalation"
  | "principal"
  | "locked"
  | "published"
  | "expired"
  | "withdrawn";

export const STAGES: { key: Stage; label: string }[] = [
  { key: "submitted", label: "Submitted" },
  { key: "triage", label: "Triage" },
  { key: "checklist", label: "Checklist review" },
  { key: "revisions", label: "Revisions" },
  { key: "escalation", label: "Escalation" },
  { key: "principal", label: "Principal sign-off" },
  { key: "locked", label: "Locked" },
  { key: "published", label: "Published" },
];

export const BOARD_STAGES: Stage[] = ["submitted", "triage", "checklist", "revisions", "escalation", "principal"];

export function stageLabel(stage: Stage): string {
  if (stage === "locked") return "Approved";
  if (stage === "expired") return "Expired";
  if (stage === "withdrawn") return "Withdrawn";
  return STAGES.find((s) => s.key === stage)?.label ?? stage;
}

/** Stage → pill variant (handoff §3 Components). */
export function stageTone(stage: Stage): PillTone {
  switch (stage) {
    case "checklist":
    case "principal":
      return "accent";
    case "revisions":
      return "warn";
    case "escalation":
      return "escalated";
    case "locked":
    case "published":
      return "pass";
    case "expired":
      return "fail";
    default:
      return "plain";
  }
}

export type LibraryStatus = "In review" | "Approved" | "Published" | "Expired";
export function libraryStatus(stage: Stage): LibraryStatus {
  if (stage === "locked") return "Approved";
  if (stage === "published") return "Published";
  if (stage === "expired") return "Expired";
  return "In review";
}

export type Risk = "High" | "Standard" | "Low";
export type PillTone = "pass" | "fail" | "warn" | "escalated" | "accent" | "plain";
export function riskTone(risk: Risk): PillTone {
  return risk === "High" ? "fail" : risk === "Low" ? "pass" : "plain";
}

/* ---------- Assets ---------- */

export type Asset = {
  id: string;
  name: string;
  product: Product;
  channel: Channel;
  stage: Stage;
  assigneeId: string | null;
  ownerId: string;
  risk: Risk;
  ageHours: number;
  due: string;
  version: number;
  updated: string;
  affiliate: (typeof AFFILIATES)[number] | null;
  headline: string;
  dark: boolean;
  promo: { start: string; end: string } | null;
  promoExpiring?: boolean;
  /** stages the review skipped (shown struck-through on the stage bar) */
  skipped?: Stage[];
  /* Set when the asset comes from the database. */
  dbId?: string;
  reviewId?: string;
  versionId?: string;
  dueISO?: string | null;
  updatedAt?: string;
  /** Who submitted the current version, gave final sign-off, and brand approval. */
  submittedBy?: string | null;
  approvedBy?: string | null;
  brandApprovedBy?: string | null;
  /** Set while the submitter's nudge is unanswered. */
  nudgedAt?: string | null;
};

export const ASSETS: Asset[] = [
  { id: "AST-2041", name: "Spring Balance Transfer email", product: "Credit card", channel: "Email", stage: "checklist", assigneeId: "u-ml", ownerId: "u-dw", risk: "High", ageHours: 48, due: "Thu 11 Dec", version: 3, updated: "Today", affiliate: null, headline: "0% intro APR", dark: true, promo: { start: "1 Jan 2027", end: "15 Apr 2027" } },
  { id: "AST-2038", name: "0% Intro APR display banner", product: "Credit card", channel: "Display", stage: "triage", assigneeId: "u-pn", ownerId: "u-tr", risk: "High", ageHours: 24, due: "Fri 12 Dec", version: 1, updated: "Yesterday", affiliate: null, headline: "0% intro APR", dark: false, promo: { start: "1 Jan 2027", end: "15 Apr 2027" } },
  { id: "AST-2033", name: "Debt consolidation landing page", product: "Personal loan", channel: "Web", stage: "revisions", assigneeId: "u-dw", ownerId: "u-dw", risk: "Standard", ageHours: 144, due: "Tue 9 Dec", version: 4, updated: "29 Nov", affiliate: null, headline: "One payment", dark: true, promo: null },
  { id: "AST-2029", name: "Prequalify in 2 minutes — SMS", product: "Mortgage prequal", channel: "SMS", stage: "escalation", assigneeId: "u-ro", ownerId: "u-hl", risk: "High", ageHours: 96, due: "Wed 10 Dec", version: 2, updated: "1 Dec", affiliate: null, headline: "Prequalify in 2 min", dark: false, promo: null },
  { id: "AST-2026", name: "Affiliate comparison table copy", product: "Personal loan", channel: "Affiliate page", stage: "checklist", assigneeId: "u-ml", ownerId: "u-kl", risk: "High", ageHours: 72, due: "Thu 11 Dec", version: 1, updated: "2 Dec", affiliate: "LendCompare", headline: "Compare rates", dark: false, promo: null },
  { id: "AST-2022", name: "Holiday cash-back social post", product: "Credit card", channel: "Social", stage: "principal", assigneeId: "u-ab", ownerId: "u-np", risk: "Low", ageHours: 24, due: "Mon 15 Dec", version: 2, updated: "Yesterday", affiliate: null, headline: "1.5% cash back", dark: false, promo: { start: "1 Dec 2026", end: "31 Dec 2026" }, promoExpiring: true, skipped: ["revisions", "escalation"] },
  { id: "AST-2019", name: "Rate-drop retargeting email", product: "Mortgage prequal", channel: "Email", stage: "submitted", assigneeId: null, ownerId: "u-tr", risk: "Standard", ageHours: 5, due: "Tue 16 Dec", version: 5, updated: "Today", affiliate: null, headline: "Rates just dropped", dark: true, promo: null },
  { id: "AST-2014", name: "Direct mail: pre-approved offer", product: "Personal loan", channel: "Direct mail", stage: "checklist", assigneeId: "u-pn", ownerId: "u-hl", risk: "Standard", ageHours: 48, due: "Sat 13 Dec", version: 2, updated: "3 Dec", affiliate: null, headline: "You're pre-approved", dark: false, promo: null },
  { id: "AST-2011", name: "No annual fee search ad set", product: "Credit card", channel: "Display", stage: "triage", assigneeId: "u-ml", ownerId: "u-np", risk: "Standard", ageHours: 20, due: "Mon 15 Dec", version: 1, updated: "Today", affiliate: null, headline: "$0 annual fee", dark: true, promo: null },
  { id: "AST-2008", name: "Home equity explainer video", product: "Mortgage prequal", channel: "Video", stage: "checklist", assigneeId: "u-ml", ownerId: "u-dw", risk: "High", ageHours: 120, due: "Mon 8 Dec", version: 2, updated: "30 Nov", affiliate: null, headline: "How prequal works", dark: true, promo: null },
  { id: "AST-2005", name: "CardScout best-cards listing", product: "Credit card", channel: "Affiliate page", stage: "revisions", assigneeId: "u-bf", ownerId: "u-bf", risk: "High", ageHours: 80, due: "Fri 12 Dec", version: 3, updated: "2 Dec", affiliate: "CardScout", headline: "Best cards 2027", dark: false, promo: null },
  { id: "AST-2003", name: "Loan payoff calculator page", product: "Personal loan", channel: "Web", stage: "principal", assigneeId: "u-ab", ownerId: "u-tr", risk: "Standard", ageHours: 30, due: "Wed 10 Dec", version: 2, updated: "Yesterday", affiliate: null, headline: "See your payoff date", dark: false, promo: null, skipped: ["escalation"] },
  { id: "AST-1998", name: "Fall rewards email", product: "Credit card", channel: "Email", stage: "published", assigneeId: "u-ab", ownerId: "u-dw", risk: "Standard", ageHours: 600, due: "—", version: 5, updated: "12 Nov", affiliate: null, headline: "Earn 2x points", dark: false, promo: { start: "1 Oct 2026", end: "20 Dec 2026" }, promoExpiring: true, skipped: ["escalation"] },
  { id: "AST-1994", name: "Holiday balance transfer email", product: "Credit card", channel: "Email", stage: "locked", assigneeId: "u-ab", ownerId: "u-np", risk: "High", ageHours: 200, due: "—", version: 2, updated: "Yesterday", affiliate: null, headline: "Transfer & save", dark: true, promo: null, skipped: ["escalation"] },
  { id: "AST-1987", name: "First-time buyer prequal page", product: "Mortgage prequal", channel: "Web", stage: "published", assigneeId: "u-ab", ownerId: "u-hl", risk: "High", ageHours: 900, due: "—", version: 3, updated: "4 Nov", affiliate: null, headline: "Your first home", dark: true, promo: null },
  { id: "AST-1979", name: "LendCompare rate widget", product: "Personal loan", channel: "Affiliate page", stage: "published", assigneeId: "u-ab", ownerId: "u-im", risk: "Standard", ageHours: 1200, due: "—", version: 2, updated: "21 Oct", affiliate: "LendCompare", headline: "Rates from 8.99% APR", dark: false, promo: { start: "1 Oct 2026", end: "18 Dec 2026" }, promoExpiring: true, skipped: ["revisions", "escalation"] },
  { id: "AST-1966", name: "Summer 0% purchase APR banner", product: "Credit card", channel: "Display", stage: "expired", assigneeId: null, ownerId: "u-tr", risk: "High", ageHours: 3000, due: "—", version: 4, updated: "1 Sep", affiliate: null, headline: "0% on purchases", dark: true, promo: { start: "1 Jun 2026", end: "31 Aug 2026" } },
  { id: "AST-1958", name: "Refinance reminder SMS", product: "Mortgage prequal", channel: "SMS", stage: "locked", assigneeId: "u-ab", ownerId: "u-hl", risk: "Standard", ageHours: 150, due: "—", version: 1, updated: "3 Dec", affiliate: null, headline: "Time to refinance?", dark: false, promo: null, skipped: ["revisions", "escalation"] },
];

export const ASSET_COUNT_TOTAL = 312;

export function getAsset(id: string): Asset | undefined {
  return ASSETS.find((a) => a.id === id);
}

/** "Today" in the mock data. */
export const MOCK_TODAY = "2026-12-05";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The asset's last-updated date as ISO yyyy-mm-dd (parses "Today", "Yesterday", "12 Nov"). */
export function updatedISO(a: Asset): string {
  if (a.updatedAt) return a.updatedAt;
  if (a.updated === "Today") return MOCK_TODAY;
  if (a.updated === "Yesterday") return "2026-12-04";
  const [day, mon] = a.updated.split(" ");
  const m = MONTHS.indexOf(mon) + 1;
  return `2026-${String(m).padStart(2, "0")}-${day.padStart(2, "0")}`;
}

export function formatAge(hours: number): string {
  if (hours < 24) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

export function isStuck(a: Asset): boolean {
  return BOARD_STAGES.includes(a.stage) && a.ageHours > 72;
}

/* ---------- Checklist templates (generated from product, channel, affiliate) ---------- */

export type CheckResult = "pending" | "pass" | "fail" | "na";

export type ChecklistTemplateItem = {
  code: string;
  title: string;
  guidance: string;
  blocker?: boolean;
  auto?: boolean;
};

export type ChecklistGroup = { regulation: string; name: string; items: ChecklistTemplateItem[] };

const TEMPLATES: Record<string, ChecklistGroup> = {
  TILA: {
    regulation: "TILA",
    name: "Truth in Lending",
    items: [
      { code: "TILA-1", title: "APR stated wherever a rate is advertised", guidance: "Any rate shown must be an APR, with equal or greater prominence than other rates.", blocker: true, auto: true },
      { code: "TILA-2", title: "Triggering terms carry full disclosure", guidance: "“0% intro APR” is a triggering term: the go-to APR and intro length must appear nearby.", blocker: true },
      { code: "TILA-3", title: "Promo period and go-to rate disclosed", guidance: "State the intro period length and the APR that applies after it ends." },
      { code: "TILA-4", title: "Schumer box linked or included", guidance: "Card solicitations must include or link the standard table of rates and fees.", auto: true },
      { code: "TILA-5", title: "Fees disclosed (balance transfer, annual)", guidance: "Balance transfer fee must be stated as $ or % alongside the offer." },
    ],
  },
  UDAAP: {
    regulation: "UDAAP",
    name: "Unfair, deceptive or abusive",
    items: [
      { code: "UDAAP-1", title: "No misleading claims of approval", guidance: "Avoid “guaranteed” or “pre-approved” unless a firm offer of credit applies.", blocker: true },
      { code: "UDAAP-2", title: "Fine print not contradicting headline", guidance: "Disclosures must clarify, not reverse, the main claim." },
      { code: "UDAAP-3", title: "Comparisons are fair and current", guidance: "Comparative claims need a dated, substantiated source." },
      { code: "UDAAP-4", title: "Urgency claims are truthful", guidance: "“Limited time” requires a real end date." },
      { code: "UDAAP-5", title: "Imagery does not imply terms", guidance: "Visuals cannot suggest benefits the product doesn’t offer.", auto: true },
    ],
  },
  "CAN-SPAM": {
    regulation: "CAN-SPAM",
    name: "Commercial email",
    items: [
      { code: "CANSPAM-1", title: "Working unsubscribe link", guidance: "One-click opt-out, honored within 10 business days.", blocker: true, auto: true },
      { code: "CANSPAM-2", title: "Physical postal address included", guidance: "Clearpath’s mailing address in the footer.", auto: true },
      { code: "CANSPAM-3", title: "Subject line is not deceptive", guidance: "Subject must reflect the content of the message." },
      { code: "CANSPAM-4", title: "Sender identified accurately", guidance: "From name and reply-to must identify Clearpath." },
    ],
  },
  TCPA: {
    regulation: "TCPA",
    name: "Texts and calls",
    items: [
      { code: "TCPA-1", title: "Prior express written consent on file", guidance: "Marketing texts require documented, specific consent.", blocker: true },
      { code: "TCPA-2", title: "STOP opt-out instructions present", guidance: "Each message must say how to opt out.", auto: true },
      { code: "TCPA-3", title: "Sent within permitted hours", guidance: "8am–9pm in the recipient’s local time.", auto: true },
    ],
  },
  "CA-MTG": {
    regulation: "CA mortgage",
    name: "California mortgage",
    items: [
      { code: "CAMTG-1", title: "NMLS ID displayed", guidance: "Company NMLS number must appear on all mortgage advertising.", blocker: true, auto: true },
      { code: "CAMTG-2", title: "DFPI license statement", guidance: "“Licensed by the Department of Financial Protection and Innovation…”" },
      { code: "CAMTG-3", title: "Equal Housing Opportunity logo", guidance: "EHO logo or statement included.", auto: true },
      { code: "CAMTG-4", title: "Prequalification not presented as approval", guidance: "Make clear prequal is not a commitment to lend.", blocker: true },
    ],
  },
  AFF: {
    regulation: "Affiliate",
    name: "Affiliate marketing",
    items: [
      { code: "AFF-1", title: "Paid relationship disclosed", guidance: "Clear and conspicuous disclosure that the affiliate is compensated.", blocker: true },
      { code: "AFF-2", title: "Ranking methodology explained", guidance: "Comparison tools must explain how products are ordered." },
      { code: "AFF-3", title: "Rates match Clearpath’s current offer", guidance: "Affiliate copy must not quote stale or better-than-actual rates.", auto: true },
    ],
  },
};

export function checklistFor(product: Product, channel: Channel | string, affiliate: boolean): ChecklistGroup[] {
  const keys: string[] = [];
  if (product === "Mortgage prequal") keys.push("CA-MTG");
  else keys.push("TILA");
  keys.push("UDAAP");
  if (channel === "Email") keys.push("CAN-SPAM");
  if (channel === "SMS") keys.push("TCPA");
  if (affiliate || channel === "Affiliate page") keys.push("AFF");
  return keys.map((k) => TEMPLATES[k]);
}

export function riskFor(product: Product, changeType: string, affiliate: boolean): Risk {
  if (changeType === "minor" || changeType === "renewal") return affiliate ? "Standard" : "Low";
  if (product === "Mortgage prequal" || affiliate) return "High";
  return changeType === "new" ? "High" : "Standard";
}

/** Deterministic starting results so each asset's workspace looks lived-in. */
export function initialResults(asset: Asset): Record<string, CheckResult> {
  const groups = checklistFor(asset.product, asset.channel, !!asset.affiliate);
  const items = groups.flatMap((g) => g.items);
  const out: Record<string, CheckResult> = {};
  if (asset.id === "AST-2041") {
    const preset: Record<string, CheckResult> = {
      "TILA-1": "pass", "TILA-2": "fail", "TILA-3": "pass", "TILA-4": "pass", "TILA-5": "pending",
      "UDAAP-1": "pass", "UDAAP-2": "pass", "UDAAP-3": "na", "UDAAP-4": "pending", "UDAAP-5": "pass",
      "CANSPAM-1": "fail", "CANSPAM-2": "pass", "CANSPAM-3": "pending", "CANSPAM-4": "pending",
    };
    return preset;
  }
  const done = ["principal", "locked", "published", "expired"].includes(asset.stage);
  const fresh = ["submitted", "triage"].includes(asset.stage);
  items.forEach((it, i) => {
    if (done) out[it.code] = "pass";
    else if (fresh) out[it.code] = it.auto ? "pass" : "pending";
    else out[it.code] = i % 4 === 1 && asset.stage === "revisions" ? "fail" : i % 3 === 0 || it.auto ? "pass" : "pending";
  });
  return out;
}

/* ---------- Workspace detail (comments, history, disclosures, audit) ---------- */

export type Comment = {
  id: string;
  authorId: string;
  when: string;
  body: string;
  code?: string;
  pin?: number;
  resolved?: boolean;
  replies?: { authorId: string; when: string; body: string }[];
};

export const COMMENTS: Comment[] = [
  { id: "c1", authorId: "u-ml", when: "Today 10:42", code: "TILA-2", pin: 1, body: "Headline uses “0% intro APR” but the go-to APR (21.24%–28.24% variable) only appears in the footer. Needs to sit next to the offer." },
  { id: "c2", authorId: "u-ml", when: "Today 10:47", code: "CANSPAM-1", pin: 2, body: "Unsubscribe link points to a staging URL. Please swap for the production preference center.", replies: [{ authorId: "u-dw", when: "Today 11:05", body: "Good catch, fixing in v4." }] },
  { id: "c3", authorId: "u-sc", when: "Yesterday 16:20", body: "Brand: CTA button colour is fine, but use sentence case: “See if you’re pre-qualified”." },
  { id: "c4", authorId: "u-pn", when: "3 Dec 09:12", code: "UDAAP-1", resolved: true, body: "v2 said “guaranteed approval”. Removed in v3, resolving." },
];

export type VersionEntry = { version: number; date: string; by: string; summary: string; outcome: string; tone: PillTone };

export function versionsFor(asset: Asset): VersionEntry[] {
  const owner = getUser(asset.ownerId)?.name ?? "—";
  const rows: VersionEntry[] = [];
  for (let v = asset.version; v >= 1; v--) {
    const current = v === asset.version;
    rows.push({
      version: v,
      date: current ? asset.updated : `${Math.max(1, 3 - (asset.version - v))} Dec`,
      by: owner,
      summary: v === 1 ? "Initial submission" : v === asset.version ? "Addressed reviewer comments" : "Copy and disclosure updates",
      outcome: current ? stageLabel(asset.stage) : "Changes requested",
      tone: current ? stageTone(asset.stage) : "warn",
    });
  }
  return rows;
}

export type Disclosure = { kind: string; text: string; placement: string; present: boolean };

export const DISCLOSURES_BY_PRODUCT: Record<Product, Disclosure[]> = {
  "Credit card": [
    { kind: "APR disclosure", text: "After the intro period, a variable APR of 21.24%–28.24% applies.", placement: "Below headline", present: false },
    { kind: "Promo terms", text: "0% intro APR on balance transfers for 15 months from account opening. 3% transfer fee (min $5).", placement: "Footer", present: true },
    { kind: "Schumer box link", text: "See Rates & Fees for full pricing terms.", placement: "Footer", present: true },
    { kind: "Unsubscribe", text: "Unsubscribe or manage preferences.", placement: "Footer", present: true },
  ],
  "Personal loan": [
    { kind: "APR range", text: "APRs range from 8.99% to 35.99%. Rate depends on credit.", placement: "Below headline", present: true },
    { kind: "Representative example", text: "A $10,000 loan over 36 months at 12.99% APR has monthly payments of $337.", placement: "Footer", present: true },
    { kind: "Credit check", text: "Checking your rate won’t affect your credit score.", placement: "Near CTA", present: true },
    { kind: "Affiliate disclosure", text: "Clearpath compensates LendCompare for referrals.", placement: "Top of page", present: false },
  ],
  "Mortgage prequal": [
    { kind: "NMLS ID", text: "Clearpath Home Lending, NMLS #1234567.", placement: "Footer", present: true },
    { kind: "Equal housing", text: "Equal Housing Opportunity.", placement: "Footer", present: true },
    { kind: "Not a commitment", text: "Prequalification is not a commitment to lend.", placement: "Near CTA", present: false },
    { kind: "DFPI license", text: "Licensed by the Department of Financial Protection and Innovation.", placement: "Footer", present: true },
  ],
};

export type AuditEvent = { at: string; actorId: string; action: string; code?: string; version?: number };

export function auditFor(asset: Asset): AuditEvent[] {
  return [
    { at: "05 Dec 10:47", actorId: "u-ml", action: "checklist.fail", code: "CANSPAM-1", version: asset.version },
    { at: "05 Dec 10:42", actorId: "u-ml", action: "checklist.fail", code: "TILA-2", version: asset.version },
    { at: "05 Dec 10:30", actorId: "u-ml", action: "checklist.pass", code: "TILA-1", version: asset.version },
    { at: "04 Dec 15:02", actorId: "u-pn", action: "review.assign → Marcus Lee", version: asset.version },
    { at: "04 Dec 14:58", actorId: "u-pn", action: `review.triage risk=${asset.risk.toLowerCase()}`, version: asset.version },
    { at: "03 Dec 17:21", actorId: asset.ownerId, action: "asset.version_created", version: asset.version },
    { at: "02 Dec 11:09", actorId: "u-pn", action: "review.request_changes", version: Math.max(1, asset.version - 1) },
    { at: "28 Nov 09:30", actorId: asset.ownerId, action: "asset.submit", version: 1 },
  ];
}

/* ---------- Notifications ---------- */

export const NOTIFICATIONS = [
  { id: "n1", kind: "Promo expiring", text: "Holiday cash-back social post: promo ends 31 Dec", href: "/assets/AST-2022" },
  { id: "n2", kind: "Mention", text: "Dana Whitfield replied on Spring Balance Transfer email", href: "/assets/AST-2041" },
  { id: "n3", kind: "Assigned", text: "No annual fee search ad set was assigned to you", href: "/assets/AST-2011" },
  { id: "n4", kind: "Escalated", text: "Prequalify in 2 minutes — SMS escalated to Legal", href: "/assets/AST-2029" },
];

/* ---------- Permissions ---------- */

export type PermState = "on" | "own" | "off";

export type Permission = { key: string; name: string; group: "Assets" | "Review" | "Audit & admin" };

export const PERMISSIONS: Permission[] = [
  { key: "asset.view", name: "View queue & assets", group: "Assets" },
  { key: "asset.submit", name: "Create submission / new version", group: "Assets" },
  { key: "asset.withdraw", name: "Withdraw submission", group: "Assets" },
  { key: "asset.publish", name: "Publish approved asset", group: "Assets" },
  { key: "asset.pull", name: "Pull / expire published asset", group: "Assets" },
  { key: "review.triage", name: "Triage (set risk tier, assign)", group: "Review" },
  { key: "checklist.complete", name: "Complete checklist items", group: "Review" },
  { key: "comment.create", name: "Comment", group: "Review" },
  { key: "review.request_changes", name: "Request changes", group: "Review" },
  { key: "review.escalate", name: "Escalate to legal", group: "Review" },
  { key: "review.resolve_escalation", name: "Resolve escalation", group: "Review" },
  { key: "review.approve_brand", name: "Brand approval", group: "Review" },
  { key: "review.approve_final", name: "Final sign-off (locks asset)", group: "Review" },
  { key: "audit.export", name: "View & export audit trail", group: "Audit & admin" },
  { key: "template.edit", name: "Edit checklist templates", group: "Audit & admin" },
  { key: "admin.permissions", name: "Manage users & permissions", group: "Audit & admin" },
];

const R = (s: string): Record<RoleKey, PermState> => {
  const keys: RoleKey[] = ["SUB", "AFF", "REV", "LEG", "PRN", "BRD", "ADM"];
  const map = { A: "on", O: "own", "-": "off" } as const;
  return Object.fromEntries(keys.map((k, i) => [k, map[s[i] as keyof typeof map]])) as Record<RoleKey, PermState>;
};

/** Order: SUB AFF REV LEG PRN BRD ADM. A = allowed, O = own/assigned, - = not allowed. */
export const MATRIX: Record<string, Record<RoleKey, PermState>> = {
  "asset.view": R("OOAAAAA"),
  "asset.submit": R("AO-----"),
  "asset.withdraw": R("OO----A"),
  "asset.publish": R("O-----A"),
  "asset.pull": R("O--AA-A"),
  "review.triage": R("--A-A-A"),
  "checklist.complete": R("--OOO--"),
  "comment.create": R("OOAAAA-"),
  "review.request_changes": R("--OOOO-"),
  "review.escalate": R("--O-O--"),
  "review.resolve_escalation": R("---O---"),
  "review.approve_brand": R("-----O-"),
  "review.approve_final": R("----O--"),
  "audit.export": R("--AAA-A"),
  "template.edit": R("---AA-A"),
  "admin.permissions": R("------A"),
};

/** Cells the fixed rules forbid changing: `${perm}:${role}` → rule text. */
export const LOCKED_CELLS: Record<string, string> = {
  "review.approve_final:ADM": "Separation of duties: admins can’t give final sign-off",
  "review.approve_final:SUB": "Separation of duties: submitters can’t approve their own work",
  "review.approve_final:AFF": "Separation of duties: affiliates can’t approve their own work",
  "asset.submit:REV": "Separation of duties: reviewers can’t submit assets they review",
  "checklist.complete:SUB": "Separation of duties: submitters can’t complete their own checklist",
};

export const FIXED_RULES = [
  "Publishing requires a locked asset with final sign-off.",
  "Separation of duties: nobody reviews or approves an asset they submitted.",
  "Locked versions are read-only; changes create a new version.",
  "The audit trail is append-only and written by the system.",
  "Every permission change is itself recorded in the audit trail.",
];

export function can(perm: string, role: RoleKey): PermState {
  return MATRIX[perm]?.[role] ?? "off";
}

/** People who only submit (submitters, affiliate partners) get the Submissions experience instead of the Queue. */
export function isSubmitterOnly(roles: RoleKey[]): boolean {
  return roles.length > 0 && roles.every((r) => r === "SUB" || r === "AFF");
}
