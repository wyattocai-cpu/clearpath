"use client";

import Link from "next/link";
import { FolderOpen } from "lucide-react";
import { StagePill } from "@/components/kit";
import { type AssetIndexItem, requestOpenAsset, useRecentAssets } from "@/components/shell/open-asset";

/** The Workspace with nothing open: open an asset, or pick up something recent. */
export function WorkspaceHome({ assets, mine, mineLabel }: { assets: AssetIndexItem[]; mine: AssetIndexItem[]; mineLabel: string }) {
  const [recent] = useRecentAssets();
  const byId = new Map(assets.map((a) => [a.id, a]));
  const recentItems = recent.map((id) => byId.get(id)).filter((a): a is AssetIndexItem => !!a).slice(0, 5);

  const Row = ({ a }: { a: AssetIndexItem }) => (
    <li>
      <Link href={`/assets/${a.id}`} className="ws-home-row">
        <span className="mono small muted">{a.id}</span>
        <span className="ws-home-name">{a.name}</span>
        <span className="small muted hide-narrow">
          {a.product} · {a.channel}
        </span>
        <StagePill stage={a.stage} />
      </Link>
    </li>
  );

  return (
    <div className="ws-home">
      <section className="card ws-home-empty">
        <FolderOpen size={28} className="muted" />
        <h1>Nothing open in the Workspace</h1>
        <p className="muted">Open an asset to review it, comment, or move it through the workflow.</p>
        <button type="button" className="btn primary" onClick={requestOpenAsset}>
          Open an asset <kbd>⌘K</kbd>
        </button>
      </section>
      {recentItems.length > 0 && (
        <section className="card flush">
          <h3 className="ws-home-head">Recently opened</h3>
          <ul className="ws-home-list">
            {recentItems.map((a) => (
              <Row key={a.id} a={a} />
            ))}
          </ul>
        </section>
      )}
      {mine.length > 0 && (
        <section className="card flush">
          <h3 className="ws-home-head">{mineLabel}</h3>
          <ul className="ws-home-list">
            {mine.map((a) => (
              <Row key={a.id} a={a} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
