import type { Asset } from "@/lib/mock-data";

const ACTIVE = ["submitted", "triage", "checklist", "escalation", "principal"] as const;

/** Waiting on reviewers (so the submitter may nudge). */
export function waitingOnReviewers(a: Asset): boolean {
  return (ACTIVE as readonly string[]).includes(a.stage);
}

/** A nudge is allowed once per 24 hours. */
export function canNudgeAgainAt(a: Asset): Date | null {
  if (!a.nudgedAt) return null;
  const t = new Date(a.nudgedAt).getTime() + 24 * 3_600_000;
  return new Date(t);
}

/** Plain-language status for the submitter: where the asset is and whose move it is. */
export function whereIs(a: Asset, name: (id: string | null) => string | undefined): { text: string; yourTurn: boolean } {
  const who = name(a.assigneeId);
  switch (a.stage) {
    case "submitted":
      return { text: "Waiting to be picked up by a reviewer", yourTurn: false };
    case "triage":
      return { text: who ? `Being triaged by ${who}` : "Being triaged", yourTurn: false };
    case "checklist":
      return { text: who ? `In review with ${who}` : "In review", yourTurn: false };
    case "escalation":
      return { text: who ? `With Legal (${who})` : "With Legal", yourTurn: false };
    case "principal":
      return { text: who ? `Awaiting final sign-off from ${who}` : "Awaiting final sign-off", yourTurn: false };
    case "revisions":
      return { text: "Changes requested: upload a new version", yourTurn: true };
    case "locked":
      return { text: "Approved, ready to publish", yourTurn: false };
    case "published":
      return { text: "Published", yourTurn: false };
    case "expired":
      return { text: "Pulled from market", yourTurn: false };
    case "withdrawn":
      return { text: "Withdrawn", yourTurn: false };
  }
}
