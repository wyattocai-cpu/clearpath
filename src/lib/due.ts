/** Due dates are calendar days (no time); compare in UTC so server and browser agree. */
const DAY = 86_400_000;

export function daysUntil(iso: string, now: number = Date.now()): number {
  const due = Date.parse(`${iso}T00:00:00Z`);
  const today = Date.parse(`${new Date(now).toISOString().slice(0, 10)}T00:00:00Z`);
  return Math.round((due - today) / DAY);
}

/** Overdue or due within 2 days → urgent; within a week → soon. */
export function dueTone(days: number): "fail" | "warn" | "plain" {
  return days <= 2 ? "fail" : days <= 7 ? "warn" : "plain";
}

export function dueRelative(days: number): string {
  if (days < -1) return `${-days} days overdue`;
  if (days === -1) return "1 day overdue";
  if (days === 0) return "due today";
  if (days === 1) return "due tomorrow";
  return `in ${days} days`;
}

/** Counts as "due this week": overdue, or due in the next 7 days. */
export function dueThisWeek(iso: string | null | undefined, now?: number): boolean {
  return !!iso && daysUntil(iso, now) <= 7;
}
