"use client";

import { BellRing } from "lucide-react";
import { useMemo, useState } from "react";
import { daysUntil, dueRelative, dueTone } from "@/lib/due";
import { fmtDue } from "@/lib/data/map";

import type { ReactNode } from "react";
import { useCurrentUser, useDirectory } from "@/components/user-context";
import {
  type Asset,
  type PillTone,
  type Risk,
  type Stage,
  initials,
  stageLabel,
  stageTone,
} from "@/lib/domain";

export function Pill({ tone = "plain", children }: { tone?: PillTone; children: ReactNode }) {
  return <span className={`pill ${tone}`}>{children}</span>;
}

export function StagePill({ stage }: { stage: Stage }) {
  return <Pill tone={stageTone(stage)}>{stageLabel(stage)}</Pill>;
}

/** Risk as plain text; only High stands out. */
export function RiskPill({ risk }: { risk: Risk }) {
  return <span className={`risk-text ${risk === "High" ? "high" : ""}`}>{risk}</span>;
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

/** A small drawn preview of the asset, laid out by channel (stands in until real renders are stored). */
export function Thumb({ asset, className = "", style }: { asset: Asset; className?: string; style?: React.CSSProperties }) {
  const cta = asset.product === "Mortgage prequal" ? "Check options" : asset.product === "Personal loan" ? "Check rate" : "Apply now";
  const line = (w: number, key?: number) => <span key={key} className="pv-line" style={{ width: `${w}%` }} />;
  const head = <span className="pv-h">{asset.headline}</span>;
  let body: React.ReactNode;
  switch (asset.channel) {
    case "Display":
      body = (
        <span className="pv pv-display">
          <span className="pv-banner">
            <span className="pv-brand" />
            {head}
            <span className="pv-cta">{cta}</span>
          </span>
          {line(70)}
          {line(55)}
        </span>
      );
      break;
    case "Social":
      body = (
        <span className="pv pv-social">
          <span className="pv-row">
            <span className="pv-avatar" />
            {line(30)}
          </span>
          <span className="pv-img">{head}</span>
          {line(85)}
          {line(60)}
        </span>
      );
      break;
    case "Web":
    case "Affiliate page":
      body = (
        <span className="pv pv-web">
          <span className="pv-chrome">
            <i />
            <i />
            <i />
            {asset.affiliate && <span className="pv-tag">{asset.affiliate}</span>}
          </span>
          <span className="pv-hero">
            {head}
            <span className="pv-cta">{cta}</span>
          </span>
          <span className="pv-cols">
            <span />
            <span />
            <span />
          </span>
        </span>
      );
      break;
    case "SMS":
      body = (
        <span className="pv pv-sms">
          <span className="pv-bubble">
            {head}
            {line(90)}
            {line(65)}
          </span>
          <span className="pv-bubble me">{line(80)}</span>
        </span>
      );
      break;
    case "Direct mail":
      body = (
        <span className="pv pv-mail">
          <span className="pv-stamp" />
          {head}
          {line(60)}
          {line(45)}
          <span className="pv-address">
            {line(70)}
            {line(55)}
          </span>
        </span>
      );
      break;
    case "Video":
      body = (
        <span className="pv pv-video">
          <span className="pv-frame">
            <span className="pv-play" />
          </span>
          {head}
        </span>
      );
      break;
    default: // Email
      body = (
        <span className="pv pv-email">
          <span className="pv-brand" />
          {head}
          <span className="pv-cta">{cta}</span>
          {[92, 84, 88, 50].map((w, i) => line(w, i))}
          <span className="pv-foot">
            {line(100)}
            {line(70)}
          </span>
        </span>
      );
  }
  return (
    <span className={`thumb ${className}`} style={style} aria-hidden data-channel={asset.channel}>
      {body}
    </span>
  );
}

/** Bell marking an asset its submitter has nudged (date on hover). */
export function NudgeMark({ at }: { at?: string | null }) {
  if (!at) return null;
  const when = new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <span className="nudge-mark" title={`Nudged by the submitter on ${when}`} aria-label={`Nudged on ${when}`} role="img">
      <BellRing size={11} strokeWidth={2.25} aria-hidden />
    </span>
  );
}

/** Due date with how close it is ("Thu 11 Dec · in 3 days"), coloured by urgency. */
export function DueTag({ iso, compact = false }: { iso?: string | null; compact?: boolean }) {
  const [now] = useState(() => Date.now());
  if (!iso) return null;
  const days = daysUntil(iso, now);
  const date = new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return (
    // Plain text, coloured only when overdue or close (like the Age column).
    <span className={`due-tag ${dueTone(days)}`} title={`Due ${fmtDue(iso)} (${dueRelative(days)})`}>
      {compact ? date : `Due ${fmtDue(iso)}, ${dueRelative(days)}`}
    </span>
  );
}

/**
 * Comment text with @Full Name mentions highlighted (the same match the server uses to notify).
 * Mentions of the current user stand out more.
 */
export function MentionText({ text }: { text: string }) {
  const dir = useDirectory();
  const me = useCurrentUser();
  const pattern = useMemo(() => {
    // Longest names first, so "@Ana Brennan-Lee" isn't cut short by "@Ana Brennan".
    const names = dir.list.map((u) => u.name).filter(Boolean).sort((a, b) => b.length - a.length);
    if (!names.length) return null;
    return new RegExp(`@(${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "g");
  }, [dir.list]);
  if (!pattern || !text.includes("@")) return <>{text}</>;
  const parts: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    const at = m.index ?? 0;
    if (at > last) parts.push(text.slice(last, at));
    const person = dir.list.find((u) => u.name === m[1]);
    parts.push(
      <span key={at} className={`mention${person?.id === me.id ? " me" : ""}`} title={person?.email}>
        {m[0]}
      </span>,
    );
    last = at + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}
