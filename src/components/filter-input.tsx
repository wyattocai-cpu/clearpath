"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { useCatalog, useCurrentUser, useDirectory } from "@/components/user-context";
import { type QueryContext, joinChips, parseQuery, splitChips, suggest } from "@/lib/filter-query";

export function useQueryContext(): QueryContext {
  const me = useCurrentUser();
  const dir = useDirectory();
  const catalog = useCatalog();
  return useMemo(
    () => ({
      me: me.id,
      people: dir.list.map((p) => ({ id: p.id, name: p.name })),
      products: [...new Set(catalog.products.map((p) => p.label))],
      affiliates: catalog.affiliates.map((a) => a.name),
    }),
    [me.id, dir.list, catalog],
  );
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

  // Finished field terms show as chips; the input holds what's still being typed.
  const { chips, text } = splitChips(value);
  const setText = (t: string) => onChange(joinChips(chips, t));
  const { from, items } = open ? suggest(text, cursor, ctx) : { from: 0, items: [] };
  const unknown = parseQuery(value).unknown;

  const focusAt = (pos: number) =>
    requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.setSelectionRange(pos, pos);
    });

  const apply = (insert: string) => {
    const rest = text.slice(cursor).replace(/^\S*/, "").replace(/^\s+/, insert.endsWith(" ") ? "" : " ");
    const next = joinChips(chips, text.slice(0, from) + insert + rest);
    onChange(next);
    // A completed term turns into a chip, so the caret goes where the remaining text starts.
    const pos = splitChips(next).text.length - rest.length;
    setCursor(pos);
    setActive(0);
    focusAt(pos);
  };

  const removeChip = (i: number) => {
    onChange(joinChips(chips.filter((_, j) => j !== i), text));
    focusAt(0);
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
      <div className={`input filter-box ${inputClassName}`} onClick={() => ref.current?.focus()}>
        {chips.map((c, i) => (
          <span key={`${c.raw}-${i}`} className={`filter-chip ${c.negate ? "neg" : ""}`}>
            <span className="filter-chip-key">
              {c.label}
              {c.negate ? " is not" : ""}
            </span>
            <span className="filter-chip-val">{c.value}</span>
            <button
              type="button"
              aria-label={`Remove ${c.label} filter`}
              onClick={(e) => {
                e.stopPropagation();
                removeChip(i);
              }}
            >
              <X size={11} />
            </button>
          </span>
        ))}
      <input
        ref={ref}
        className="filter-box-input"
        placeholder={chips.length ? "" : placeholder}
        value={text}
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
          setCursor(e.currentTarget.selectionStart ?? text.length);
        }}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onChange={(e) => {
          setText(e.target.value);
          setCursor(e.target.selectionStart ?? e.target.value.length);
          setActive(0);
          setOpen(true);
        }}
        onSelect={(e) => setCursor(e.currentTarget.selectionStart ?? text.length)}
        onKeyDown={(e) => {
          const el = e.currentTarget;
          if (e.key === "Backspace" && chips.length && el.selectionStart === 0 && el.selectionEnd === 0) {
            e.preventDefault();
            removeChip(chips.length - 1);
            return;
          }
          if (!items.length) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((i) => (i + 1) % items.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => (i - 1 + items.length) % items.length);
          } else if (e.key === "Tab" || (e.key === "Enter" && text.slice(from, cursor).length > 0)) {
            e.preventDefault();
            apply(items[active].insert);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      </div>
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
            Tab to complete · <code>-field:</code> excludes · commas mean “or” · <code>*</code> and <code>?</code> are wildcards
          </li>
        </ul>
      )}
      {unknown.length > 0 && !open && <span className="filter-unknown small">Unknown filter: {unknown.join(", ")}</span>}
    </form>
  );
}
