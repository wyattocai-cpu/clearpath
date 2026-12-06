"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { StagePill } from "@/components/kit";
import { useCurrentUser } from "@/components/user-context";
import type { Stage } from "@/lib/domain";
import { useStored } from "@/lib/use-stored";

export type AssetIndexItem = { id: string; name: string; stage: Stage; product: string; channel: string };

const OPEN_EVENT = "cp-open-asset";

/** Ask the shell to show the Open asset dialog (from any page). */
export function requestOpenAsset() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

/** Assets this user opened in the Workspace, most recent first (kept in this browser). */
export function useRecentAssets(): [string[], (id: string) => void] {
  const me = useCurrentUser();
  const [raw, setRaw] = useStored<string>(`cp.workspace.recent.${me.id}`, "");
  const ids = useMemo(() => raw.split(",").filter(Boolean), [raw]);
  const push = (id: string) => setRaw([id, ...ids.filter((x) => x !== id)].slice(0, 8).join(","));
  return [ids, push];
}

export function OpenAssetDialog({ assets }: { assets: AssetIndexItem[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [recent] = useRecentAssets();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const show = () => {
      setQ("");
      setActive(0);
      setOpen(true);
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        show();
      }
    };
    window.addEventListener(OPEN_EVENT, show);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(OPEN_EVENT, show);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    if (open) requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  const byId = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);
  const term = q.trim().toLowerCase();
  const list = term
    ? assets.filter((a) => `${a.id} ${a.name} ${a.product} ${a.channel}`.toLowerCase().includes(term)).slice(0, 12)
    : [...recent.map((id) => byId.get(id)).filter((a): a is AssetIndexItem => !!a), ...assets.filter((a) => !recent.includes(a.id))].slice(0, 12);
  const recentCount = term ? 0 : recent.filter((id) => byId.has(id)).length;

  if (!open) return null;
  const go = (a: AssetIndexItem) => {
    setOpen(false);
    router.push(`/assets/${a.id}`);
  };

  return (
    <>
      <div className="scrim" style={{ inset: 0, zIndex: 60 }} onClick={() => setOpen(false)} />
      <div className="card open-asset" role="dialog" aria-modal="true" aria-label="Open an asset">
        <div className="input-search">
          <Search size={14} />
          <input
            ref={inputRef}
            className="input"
            placeholder="Open an asset by name or ID…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setOpen(false);
              else if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((i) => Math.min(list.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter" && list[active]) go(list[active]);
            }}
            aria-label="Find an asset"
          />
        </div>
        <ul className="open-asset-list" role="listbox">
          {list.map((a, i) => (
            <li key={a.id}>
              {i === 0 && recentCount > 0 && <div className="section-label open-asset-group">Recent</div>}
              {i === recentCount && i > 0 && <div className="section-label open-asset-group">All assets</div>}
              <button
                type="button"
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => go(a)}
              >
                <span className="mono small muted">{a.id}</span>
                <span className="open-asset-name">{a.name}</span>
                <StagePill stage={a.stage} />
              </button>
            </li>
          ))}
          {list.length === 0 && <li className="muted" style={{ padding: 12 }}>No assets match “{q}”.</li>}
        </ul>
        <div className="small muted open-asset-foot">↑↓ to move · Enter to open · Esc to close · ⌘K from anywhere</div>
      </div>
    </>
  );
}
