/**
 * @Full Name mentions. One matcher for the server (who gets notified) and the client (what's
 * highlighted), so the two can't disagree. Case doesn't matter; the name must end at a word boundary
 * ("@Marcus Leeway" doesn't mention Marcus Lee), and the "@" must start a word (not "a@b").
 */
export type Mentionable = { id: string; name: string };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A global regex matching "@Name" for any of these people, longest names first. Null if nobody. */
export function mentionPattern(people: Mentionable[]): RegExp | null {
  const names = people
    .map((p) => p.name.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  if (!names.length) return null;
  return new RegExp(`(?<![\\p{L}\\p{N}])@(${names.map(escape).join("|")})(?![\\p{L}\\p{N}])`, "giu");
}

/** The people mentioned in `body`, each once. */
export function findMentions<T extends Mentionable>(body: string, people: T[]): T[] {
  const re = mentionPattern(people);
  if (!re) return [];
  const byName = new Map(people.map((p) => [p.name.trim().toLowerCase(), p]));
  const found = new Map<string, T>();
  for (const m of body.matchAll(re)) {
    const p = byName.get(m[1].toLowerCase());
    if (p) found.set(p.id, p);
  }
  return [...found.values()];
}
