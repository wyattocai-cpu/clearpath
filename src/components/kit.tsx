"use client";

import type { ReactNode } from "react";
import { useDirectory } from "@/components/user-context";
import {
  type Asset,
  type PillTone,
  type Risk,
  type Stage,
  initials,
  riskTone,
  stageLabel,
  stageTone,
} from "@/lib/mock-data";

export function Pill({ tone = "plain", children }: { tone?: PillTone; children: ReactNode }) {
  return <span className={`pill ${tone}`}>{children}</span>;
}

export function StagePill({ stage }: { stage: Stage }) {
  return <Pill tone={stageTone(stage)}>{stageLabel(stage)}</Pill>;
}

export function RiskPill({ risk }: { risk: Risk }) {
  return <Pill tone={riskTone(risk)}>{risk}</Pill>;
}

export function Badge({ children }: { children: ReactNode }) {
  return <span className="badge">{children}</span>;
}

export function Avatar({ name, lg }: { name?: string; lg?: boolean }) {
  if (!name) return <span className={`avatar empty${lg ? " lg" : ""}`} aria-hidden>·</span>;
  return (
    <span className={`avatar${lg ? " lg" : ""}`} aria-hidden>
      {initials(name)}
    </span>
  );
}

export function Person({ userId, fallback = "Unassigned" }: { userId: string | null | undefined; fallback?: string }) {
  const u = useDirectory().get(userId);
  return (
    <span className="person">
      <Avatar name={u?.name} />
      <span className={u ? undefined : "muted"}>{u?.name ?? fallback}</span>
    </span>
  );
}

export function Thumb({ asset, className = "", style }: { asset: Asset; className?: string; style?: React.CSSProperties }) {
  return (
    <span className={`thumb${asset.dark ? " dark" : ""} ${className}`} style={style} aria-hidden>
      {asset.headline}
    </span>
  );
}
