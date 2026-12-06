import type { RoleKey } from "@/lib/domain";

/**
 * Every notification kind: its bell label, what the email says, and who it's for (used to show
 * only relevant email settings). One place, shared by the bell, the emails and Profile.
 */
export type NotificationKind =
  | "submitted"
  | "changes_requested"
  | "approved"
  | "new_submission"
  | "assignment"
  | "approval_needed"
  | "escalation"
  | "mention"
  | "nudge"
  | "promo_expiring";

type KindInfo = {
  /** Short label in the bell. */
  label: string;
  /** The email's heading. */
  heading: string;
  /** One line under the heading: what to do next. */
  next: string;
  /** The email button. */
  cta: string;
  /** On Profile: "Email me when…" */
  setting: string;
  /** Roles it's relevant to; "all" for everyone. */
  for: RoleKey[] | "all";
};

export const NOTIFICATION_KINDS: Record<NotificationKind, KindInfo> = {
  submitted: {
    label: "Received",
    heading: "We received your submission",
    next: "Nothing to do for now. We’ll email you if a reviewer needs changes, and when it’s approved.",
    cta: "View submission",
    setting: "my submission is received",
    for: ["SUB", "AFF", "ADM"],
  },
  changes_requested: {
    label: "Changes requested",
    heading: "Changes requested",
    next: "A reviewer needs changes before this can be approved. See what’s failing and upload a new version.",
    cta: "See what to fix",
    setting: "a reviewer requests changes",
    for: ["SUB", "AFF", "ADM"],
  },
  approved: {
    label: "Approved",
    heading: "Approved",
    next: "Your submission has final sign-off and is ready to publish.",
    cta: "View approval",
    setting: "my submission is approved",
    for: ["SUB", "AFF", "ADM"],
  },
  new_submission: {
    label: "New submission",
    heading: "New submission to pick up",
    next: "It’s waiting for a reviewer. Assign it to yourself to start the review.",
    cta: "Pick it up",
    setting: "a new submission is waiting to be picked up",
    for: ["REV"],
  },
  assignment: {
    label: "Assigned",
    heading: "A review is yours",
    next: "Work through the checklist, then approve it or request changes.",
    cta: "Start reviewing",
    setting: "a review is assigned to me",
    for: ["REV", "LEG", "PRN", "BRD", "ADM"],
  },
  approval_needed: {
    label: "Sign-off needed",
    heading: "Ready for your final sign-off",
    next: "The checklist is complete. Give final sign-off, or send it back.",
    cta: "Review and sign off",
    setting: "something is ready for my final sign-off",
    for: ["PRN", "ADM"],
  },
  escalation: {
    label: "Escalated",
    heading: "Escalated to Legal",
    next: "A reviewer needs a legal opinion before it can go further.",
    cta: "Review the escalation",
    setting: "something is escalated to Legal",
    for: ["LEG", "ADM"],
  },
  mention: {
    label: "Mention",
    heading: "You were mentioned",
    next: "Someone mentioned you in a comment.",
    cta: "Read the comment",
    setting: "someone mentions me",
    for: "all",
  },
  nudge: {
    label: "Nudge",
    heading: "A submitter nudged you",
    next: "They’re waiting on this review.",
    cta: "Open the review",
    setting: "a submitter nudges me",
    for: ["REV", "LEG", "PRN", "BRD", "ADM"],
  },
  promo_expiring: {
    label: "Promo expiring",
    heading: "A promotion is about to expire",
    next: "Pull or renew the asset before its promo end date.",
    cta: "Open the asset",
    setting: "a promotion I own is about to expire",
    for: "all",
  },
};

export function isNotificationKind(k: string): k is NotificationKind {
  return k in NOTIFICATION_KINDS;
}

/** The kinds worth showing in someone's email settings, given their roles. */
export function kindsFor(roles: RoleKey[]): NotificationKind[] {
  return (Object.keys(NOTIFICATION_KINDS) as NotificationKind[]).filter((k) => {
    const f = NOTIFICATION_KINDS[k].for;
    return f === "all" || f.some((r) => roles.includes(r));
  });
}
