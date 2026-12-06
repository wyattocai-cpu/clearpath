"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { useCurrentUser, useDirectory } from "@/components/user-context";
import { type QueryContext, parseQuery, suggest } from "@/lib/filter-query";

export function useQueryContext(): QueryContext {
  const me = useCurrentUser();
  const dir = useDirectory();
  return useMemo(() => ({ me: me.id, people: dir.list.map((p) => ({ id: p.id, name: p.name })) }), [me.id, dir.list]);
}

/** Search box that understands `field:value` terms and suggests fields and values as you type. */
export function FilterInput({
  value,
  onChange,
  onSubmit,
  placeholder = "Search, or filter with approver:, submitter:, stage:…",
  className = "",
  inputClassName = "",
  label = "Search and filter",
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit?: (v: string) => void;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  label?: string;
}) {
  const ctx = useQueryContext();
  const ref = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [active, setActive] = useState(0);

  const { from, items } = open ? suggest(value, cursor, ctx) : { from: 0, items: [] };
  const unknown = parseQuery(value).unknown;

  const apply = (insert: string) => {
    const rest = value.slice(cursor).replace(/^\S*/, "");
    const next = value.slice(0, from) + insert + rest.replace(/^\s+/, insert.endsWith(" ") ? "" : " ");
    onChange(next);
    const pos = from + insert.length;
    setCursor(pos);
    setActive(0);
    requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.setSelectionRange(pos, pos);
    });
  };

  return (
    <form
      className={`input-search filter-input ${className}`}
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        setOpen(false);
        onSubmit?.(value.trim());
      }}
    >
      <Search size={14} />
      <input
        ref={ref}
        className={`input ${inputClassName}`}
        placeholder={placeholder}
        value={value}
        aria-label={label}
        role="combobox"
        aria-expanded={items.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={items.length ? `${listId}-${active}` : undefined}
        autoComplete="off"
        spellCheck={false}
        onFocus={(e) => {
          setOpen(true);
          setCursor(e.currentTarget.selectionStart ?? value.length);
        }}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onChange={(e) => {
          onChange(e.target.value);
          setCursor(e.target.selectionStart ?? e.target.value.length);
          setActive(0);
          setOpen(true);
        }}
        onSelect={(e) => setCursor(e.currentTarget.selectionStart ?? value.length)}
        onKeyDown={(e) => {
          if (!items.length) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((i) => (i + 1) % items.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => (i - 1 + items.length) % items.length);
          } else if (e.key === "Tab" || (e.key === "Enter" && value.slice(from, cursor).length > 0)) {
            e.preventDefault();
            apply(items[active].insert);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {items.length > 0 && (
        <ul className="filter-suggest" id={listId} role="listbox">
          {items.map((s, i) => (
            <li
              key={s.insert}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                apply(s.insert);
              }}
              onMouseEnter={() => setActive(i)}
            >
              <code>{s.label}</code>
              {s.hint && <span className="muted small">{s.hint}</span>}
            </li>
          ))}
          <li className="filter-suggest-foot small muted" role="presentation">
            Tab to complete · <code>-field:</code> excludes · commas mean “or”
          </li>
        </ul>
      )}
      {unknown.length > 0 && !open && <span className="filter-unknown small">Unknown filter: {unknown.join(", ")}</span>}
    </form>
  );
}
