/**
 * Shared types and labels for values that come from the database (roles, stages, products,
 * channels, risk tiers), plus pure display helpers. No data lives here: everything shown
 * in the app is loaded from Supabase.
 */

/* ---------- Roles (the app_role enum) ---------- */

export type RoleKey = "SUB" | "AFF" | "REV" | "LEG" | "PRN" | "BRD" | "ADM";

/** Display names for the app_role enum values, in the order roles are listed. */
export const ROLES: { key: RoleKey; name: string; short: string }[] = [
  { key: "SUB", name: "Submitter", short: "Submitter" },
  { key: "AFF", name: "Affiliate partner", short: "Affiliate partner" },
  { key: "REV", name: "Reviewer", short: "Reviewer" },
  { key: "LEG", name: "Legal counsel", short: "Legal counsel" },
  { key: "PRN", name: "Principal reviewer", short: "Principal" },
  { key: "BRD", name: "Brand / design rep", short: "Brand / design" },
  { key: "ADM", name: "Admin", short: "Admin" },
];

export function roleName(key: RoleKey): string {
  return ROLES.find((r) => r.key === key)?.name ?? key;
}

/** People who only submit (submitters, affiliate partners) get the Submissions experience instead of the Queue. */
export function isSubmitterOnly(roles: RoleKey[]): boolean {
  return roles.length > 0 && roles.every((r) => r === "SUB" || r === "AFF");
}

export type PermState = "on" | "own" | "off";

/** A row of the permissions table. */
export type Permission = { key: string; name: string; group: PermGroup };
export type PermGroup = "Assets" | "Review" | "Audit & admin";
export const PERM_GROUPS: PermGroup[] = ["Assets", "Review", "Audit & admin"];
export const PERM_GROUP_FROM_DB: Record<string, PermGroup> = { assets: "Assets", review: "Review", audit_admin: "Audit & admin" };

export function initials(name: string): string {
  return name
    .replace(/\./g, "")
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/* ---------- Products and channels (the product_category and channel enums) ---------- */

export type Product = "Credit card" | "Personal loan" | "Mortgage prequal";
export const CHANNELS = ["Email", "Display", "Social", "Web", "SMS", "Affiliate page", "Direct mail", "Video"] as const;
export type Channel = (typeof CHANNELS)[number];

/* ---------- Workflow (the workflow_stage enum) ---------- */

export type Stage = "submitted" | "checklist" | "revisions" | "escalation" | "principal" | "locked" | "published" | "expired" | "withdrawn";

/** The stages shown on the stage bar, in order. */
export const STAGES: { key: Stage; label: string }[] = [
  { key: "submitted", label: "Submitted" },
  { key: "checklist", label: "Checklist review" },
  { key: "revisions", label: "Revisions" },
  { key: "escalation", label: "Escalation" },
  { key: "principal", label: "Principal sign-off" },
  { key: "locked", label: "Locked" },
  { key: "published", label: "Published" },
];

/** What happens in each stage, in a sentence (stage bar tooltips and Help). */
export const STAGE_HELP: Record<Stage, string> = {
  submitted: "Waiting to be picked up. A reviewer assigns it, sets the risk tier and due date, then starts the review.",
  checklist: "The assigned reviewer checks every item: pass, fail with a note, or not applicable.",
  revisions: "Sent back to the submitter with a note. Their new version returns to the same reviewer.",
  escalation: "With Legal for an opinion. Legal resolves it back to the reviewer or on to sign-off.",
  principal: "Every item passed. A principal reviewer gives final sign-off, which locks the version.",
  locked: "Approved and read-only. Any change needs a new version and a new review.",
  published: "Live in market. It can be pulled at any time, and is flagged before its promo ends.",
  expired: "Pulled from market. It must not be used.",
  withdrawn: "Withdrawn by its submitter.",
};

/** Stages with work in progress (the queue board's columns). */
export const BOARD_STAGES: Stage[] = ["submitted", "checklist", "revisions", "escalation", "principal"];

export function stageLabel(stage: Stage): string {
  if (stage === "locked") return "Approved";
  if (stage === "expired") return "Expired";
  if (stage === "withdrawn") return "Withdrawn";
  return STAGES.find((s) => s.key === stage)?.label ?? stage;
}

export type PillTone = "pass" | "fail" | "warn" | "escalated" | "accent" | "plain";

/** Stage → pill variant. */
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
export function riskTone(risk: Risk): PillTone {
  return risk === "High" ? "fail" : risk === "Low" ? "pass" : "plain";
}

export type CheckResult = "pending" | "pass" | "fail" | "na";

/* ---------- Assets (a row of the asset_queue view) ---------- */

export type Asset = {
  /** Asset code, e.g. AST-2033. */
  id: string;
  name: string;
  product: Product;
  productName: string;
  channel: Channel;
  stage: Stage;
  assigneeId: string | null;
  ownerId: string;
  risk: Risk;
  /** Hours in the current stage. */
  ageHours: number;
  /** In a working stage for more than 3 days (the view's is_stuck). */
  stuck: boolean;
  due: string;
  version: number;
  updated: string;
  affiliate: string | null;
  headline: string;
  dark: boolean;
  promo: { start: string; end: string } | null;
  promoExpiring?: boolean;
  /** Stages the review skipped (struck through on the stage bar). */
  skipped?: Stage[];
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

export function formatAge(hours: number): string {
  if (hours < 24) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

export function isStuck(a: Asset): boolean {
  return a.stuck;
}
