"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Avatar } from "@/components/kit";
import { useCurrentUser, useDirectory, type Person } from "@/components/user-context";
import { roleName } from "@/lib/domain";

const MAX_QUERY = 30;
const MAX_SHOWN = 6;

/** The "@query" being typed just before the caret, if any. */
function activeQuery(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf("@");
  if (at < 0) return null;
  // "@" must start a word, so emails ("a@b.com") don't trigger it.
  if (at > 0 && /[\p{L}\p{N}]/u.test(before[at - 1])) return null;
  const query = before.slice(at + 1);
  if (query.length > MAX_QUERY || /[\n@]/.test(query) || /^\s/.test(query)) return null;
  return { start: at, query };
}

/** People whose name matches: word-prefix matches first, then anywhere in the name. */
function rank(people: Person[], query: string): Person[] {
  const q = query.trim().toLowerCase();
  if (!q) return people.slice(0, MAX_SHOWN);
  const scored: [Person, number][] = [];
  for (const p of people) {
    const name = p.name.toLowerCase();
    if (name.startsWith(q)) scored.push([p, 0]);
    else if (name.split(/\s+/).some((w) => w.startsWith(q))) scored.push([p, 1]);
    else if (name.includes(q)) scored.push([p, 2]);
  }
  return scored
    .sort((a, b) => a[1] - b[1] || a[0].name.localeCompare(b[0].name))
    .slice(0, MAX_SHOWN)
    .map(([p]) => p);
}

/**
 * A textarea that suggests people after "@" and inserts their exact name, so the mention is
 * recognised (and notified) on save. Arrow keys move, Enter or Tab picks, Escape closes.
 */
export function MentionTextarea({
  value,
  onChange,
  className = "textarea",
  placeholder,
  rows,
  autoFocus,
  ariaLabel,
  onKeyDown,
  menuPlacement = "above",
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  placeholder?: string;
  rows?: number;
  autoFocus?: boolean;
  ariaLabel?: string;
  /** Keys the suggestion list doesn't use (Esc and Enter while it's closed, ⌘Enter, …). */
  onKeyDown?: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  /** Open suggestions above the field (default) or below it, wherever there's room. */
  menuPlacement?: "above" | "below";
}) {
  const dir = useDirectory();
  const me = useCurrentUser();
  const ref = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  const [caret, setCaret] = useState(0);
  const [active, setActive] = useState(0);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const pendingCaret = useRef<number | null>(null);

  const people = useMemo(() => dir.list.filter((u) => u.active && u.id !== me.id), [dir.list, me.id]);
  const q = activeQuery(value, caret);
  const matches = q && q.start !== dismissedAt ? rank(people, q.query) : [];
  const open = matches.length > 0;
  const highlighted = Math.min(active, Math.max(0, matches.length - 1));

  // Put the caret after an inserted name once React has written the new value.
  useEffect(() => {
    if (pendingCaret.current == null || !ref.current) return;
    ref.current.setSelectionRange(pendingCaret.current, pendingCaret.current);
    pendingCaret.current = null;
  }, [value]);

  const pick = (p: Person) => {
    if (!q) return;
    const insert = `@${p.name} `;
    const next = value.slice(0, q.start) + insert + value.slice(caret).replace(/^ /, "");
    const pos = q.start + insert.length;
    pendingCaret.current = pos;
    setCaret(pos);
    setActive(0);
    onChange(next);
    // The inserted name still matches its own "@", so close the list for this mention.
    setDismissedAt(q.start);
    ref.current?.focus();
  };

  const sync = (el: HTMLTextAreaElement) => setCaret(el.selectionStart ?? el.value.length);

  return (
    <div className="mention-field">
      <textarea
        ref={ref}
        className={className}
        value={value}
        rows={rows}
        placeholder={placeholder}
        autoFocus={autoFocus}
        aria-label={ariaLabel}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${highlighted}` : undefined}
        onChange={(e) => {
          onChange(e.target.value);
          sync(e.target);
          setActive(0);
          setDismissedAt(null);
        }}
        onSelect={(e) => sync(e.currentTarget)}
        onBlur={() => setDismissedAt(q?.start ?? null)}
        onKeyDown={(e) => {
          if (!open) return onKeyDown?.(e);
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((highlighted + 1) % matches.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((highlighted - 1 + matches.length) % matches.length);
          } else if (e.key === "Enter" || e.key === "Tab") {
            e.preventDefault();
            pick(matches[highlighted]);
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            setDismissedAt(q!.start);
          } else onKeyDown?.(e);
        }}
      />
      {open && (
        <ul className={`menu mention-menu${menuPlacement === "below" ? " below" : ""}`} role="listbox" id={listId} aria-label="Mention someone">
          {matches.map((p, i) => (
            <li
              key={p.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === highlighted}
              className="mention-option"
              // mousedown, not click: keeps focus (and the caret) in the textarea.
              onMouseDown={(e) => {
                e.preventDefault();
                pick(p);
              }}
              onMouseEnter={() => setActive(i)}
            >
              <Avatar name={p.name} />
              <span className="mention-option-name">{p.name}</span>
              <span className="small muted">{p.roles[0] ? roleName(p.roles[0]) : ""}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
