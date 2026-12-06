"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, UserMinus, UserPlus } from "lucide-react";
import { Avatar } from "@/components/kit";
import type { Person } from "@/components/user-context";
import { roleName } from "@/lib/domain";

type Option = { key: string; value: string | null; label: string; sub?: string; person?: Person; icon?: "me" | "none" };

/**
 * A branded single-select for people (the review assignee). A button shows the current person;
 * the list offers "Assign to me", "Unassigned" and everyone eligible, with type-to-filter.
 * Keyboard: Enter/Space/↓ opens, ↑↓ move, Enter picks, Escape closes.
 */
export function PersonPicker({
  value,
  people,
  meId,
  canTakeIt,
  onChange,
  disabled,
  label,
}: {
  value: string | null;
  people: Person[];
  meId: string;
  canTakeIt: boolean;
  onChange: (id: string | null, viaAssignToMe: boolean) => void;
  disabled?: boolean;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const listId = useId();
  const current = people.find((p) => p.id === value);

  const options = useMemo<Option[]>(() => {
    const q = filter.trim().toLowerCase();
    const list: Option[] = [];
    if (!q) {
      if (canTakeIt && value !== meId) list.push({ key: "me", value: meId, label: "Assign to me", icon: "me" });
      list.push({ key: "none", value: null, label: "Unassigned", icon: "none" });
    }
    for (const p of people) {
      if (q && !p.name.toLowerCase().includes(q)) continue;
      list.push({ key: p.id, value: p.id, label: p.id === meId ? `${p.name} (you)` : p.name, sub: p.roles[0] ? roleName(p.roles[0]) : undefined, person: p });
    }
    return list;
  }, [people, filter, canTakeIt, value, meId]);
  const highlighted = Math.min(active, Math.max(0, options.length - 1));

  const close = (refocus = true) => {
    setOpen(false);
    setFilter("");
    if (refocus) trigger.current?.focus();
  };
  const openList = () => {
    if (disabled) return;
    setOpen(true);
    setActive(Math.max(0, options.findIndex((o) => o.key !== "me" && o.value === value)));
  };
  const choose = (o: Option) => {
    close();
    if (o.value !== value) onChange(o.value, o.key === "me");
  };

  useEffect(() => {
    if (!open) return;
    search.current?.focus();
    const onDoc = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) close(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  // Keep the highlighted option in view while arrowing through a long list.
  useEffect(() => {
    if (open) document.getElementById(`${listId}-${highlighted}`)?.scrollIntoView({ block: "nearest" });
  }, [open, highlighted, listId]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((highlighted + 1) % options.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((highlighted - 1 + options.length) % options.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (options[highlighted]) choose(options[highlighted]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Tab") close(false);
  };

  return (
    <div className="picker" ref={root}>
      <button
        ref={trigger}
        type="button"
        className="picker-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${current?.name ?? "Unassigned"}`}
        disabled={disabled}
        onClick={() => (open ? close() : openList())}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            openList();
          }
        }}
      >
        <Avatar name={current?.name} />
        <span className={current ? "picker-value" : "picker-value muted"}>{current ? (current.id === meId ? `${current.name} (you)` : current.name) : "Unassigned"}</span>
        <ChevronDown size={14} className="picker-chev" aria-hidden />
      </button>

      {open && (
        <div className="menu picker-menu">
          <label className="picker-search">
            <Search size={13} aria-hidden />
            <input
              ref={search}
              value={filter}
              placeholder="Find a person…"
              aria-label="Find a person"
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={options[highlighted] ? `${listId}-${highlighted}` : undefined}
              onChange={(e) => {
                setFilter(e.target.value);
                setActive(0);
              }}
              onKeyDown={onKey}
            />
          </label>
          <ul role="listbox" id={listId} aria-label={label} className="picker-list">
            {options.map((o, i) => {
              const selected = o.key !== "me" && o.value === value;
              return (
                <li
                  key={o.key}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={selected}
                  data-active={i === highlighted || undefined}
                  className={`picker-option${o.key === "none" && !filter ? " divider-after" : ""}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(o)}
                  onMouseEnter={() => setActive(i)}
                >
                  {o.icon === "me" ? (
                    <span className="picker-icon accent"><UserPlus size={13} /></span>
                  ) : o.icon === "none" ? (
                    <span className="picker-icon"><UserMinus size={13} /></span>
                  ) : (
                    <Avatar name={o.person?.name} />
                  )}
                  <span className={o.icon === "me" ? "picker-option-name strong accent-text" : "picker-option-name"}>{o.label}</span>
                  {o.sub && <span className="small muted picker-option-sub">{o.sub}</span>}
                  {selected && <Check size={14} className="picker-check" aria-hidden />}
                </li>
              );
            })}
            {options.length === 0 && <li className="picker-empty small muted">No one matches “{filter}”.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
