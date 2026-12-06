"use client";

import { useRef, useState } from "react";
import type { Anchor, CommentItem } from "@/lib/data/detail";
import { MentionTextarea } from "@/components/mention-textarea";

export type Area = { x: number; y: number; w: number; h: number };

/** A click without a drag highlights a box this size, centred on the click. */
const CLICK_W = 0.24;
const CLICK_H = 0.08;
/** Drags smaller than this (as a fraction of the asset) count as a click. */
const MIN_DRAG = 0.015;

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const pct = (n: number) => `${n * 100}%`;

/**
 * Layer over the asset: highlighted areas and pins for comments, and the comment tool.
 * While drawing, a transparent sheet covers the asset (so drags work over PDFs and
 * HTML in iframes too); drag to highlight an area, or click for a default-sized one.
 */
export function Markup({
  pins,
  visible,
  activePin,
  onPin,
  drawing,
  pending,
  onPost,
  onCancel,
}: {
  pins: CommentItem[];
  visible: boolean;
  activePin: number | null;
  onPin: (p: number) => void;
  drawing: boolean;
  pending: boolean;
  onPost: (area: Area, body: string) => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const [live, setLive] = useState<Area | null>(null);
  const [draft, setDraft] = useState<Area | null>(null);
  // Leaving the tool (Esc, toolbar button, a post) drops any half-drawn area.
  const [wasDrawing, setWasDrawing] = useState(drawing);
  if (drawing !== wasDrawing) {
    setWasDrawing(drawing);
    if (!drawing) {
      setLive(null);
      setDraft(null);
    }
  }

  const at = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
  };
  const boxFrom = (a: { x: number; y: number }, b: { x: number; y: number }): Area => ({
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x),
    h: Math.abs(a.y - b.y),
  });

  const cancel = () => {
    start.current = null;
    setLive(null);
    setDraft(null);
    onCancel();
  };

  return (
    <div ref={ref} className="markup" data-drawing={drawing || undefined}>
      {visible &&
        pins.map((c) => (
          <Mark key={c.id} comment={c} anchor={c.anchor!} active={activePin === c.pin} onPin={onPin} />
        ))}

      {drawing && !draft && (
        <div
          className="markup-sheet"
          aria-label="Drag over the asset to highlight an area"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            start.current = at(e);
            setLive({ ...start.current, w: 0, h: 0 });
          }}
          onPointerMove={(e) => start.current && setLive(boxFrom(start.current, at(e)))}
          onPointerUp={(e) => {
            if (!start.current) return;
            const box = boxFrom(start.current, at(e));
            start.current = null;
            setLive(null);
            if (box.w < MIN_DRAG && box.h < MIN_DRAG) {
              // A click: a default-sized box centred on it, kept on the asset.
              const x = clamp(box.x - CLICK_W / 2);
              const y = clamp(box.y - CLICK_H / 2);
              setDraft({ x: Math.min(x, 1 - CLICK_W), y: Math.min(y, 1 - CLICK_H), w: CLICK_W, h: CLICK_H });
            } else {
              setDraft(box);
            }
          }}
          onPointerCancel={() => {
            start.current = null;
            setLive(null);
          }}
        />
      )}

      {live && <div className="markup-box draft" style={boxStyle(live)} />}

      {draft && (
        <>
          <div className="markup-box draft" style={boxStyle(draft)} />
          <DraftForm
            area={draft}
            pending={pending}
            onCancel={cancel}
            onPost={(body) => {
              onPost(draft, body);
              setDraft(null);
            }}
          />
        </>
      )}
    </div>
  );
}

function boxStyle(a: Area): React.CSSProperties {
  return { left: pct(a.x), top: pct(a.y), width: pct(a.w), height: pct(a.h) };
}

/** One comment on the asset: a highlighted area with its number, or a point pin for older comments. */
function Mark({ comment: c, anchor, active, onPin }: { comment: CommentItem; anchor: Anchor; active: boolean; onPin: (p: number) => void }) {
  const label = `Comment ${c.pin}${c.code ? ` (${c.code})` : ""}: ${c.body}`;
  const pin = (
    <button type="button" className={`pin ${active ? "active" : ""}`} onClick={() => onPin(c.pin!)} aria-label={label} title={c.body}>
      {c.pin}
    </button>
  );
  if (anchor.w && anchor.h) {
    return (
      <div className={`markup-box ${active ? "active" : ""}`} style={boxStyle({ x: anchor.x, y: anchor.y, w: anchor.w, h: anchor.h })}>
        {pin}
      </div>
    );
  }
  return (
    <div className="markup-point" style={{ left: pct(anchor.x), top: pct(anchor.y) }}>
      {pin}
    </div>
  );
}

/** The comment box that opens beside a freshly drawn area. */
function DraftForm({ area, pending, onPost, onCancel }: { area: Area; pending: boolean; onPost: (body: string) => void; onCancel: () => void }) {
  const [body, setBody] = useState("");
  // Open below the area, or above it when the area is near the bottom; align to whichever side has room.
  const below = area.y + area.h < 0.7;
  const style: React.CSSProperties = {
    ...(below ? { top: `calc(${pct(area.y + area.h)} + 8px)` } : { bottom: `calc(${pct(1 - area.y)} + 8px)` }),
    ...(area.x + area.w / 2 < 0.5 ? { left: pct(area.x) } : { right: pct(1 - area.x - area.w) }),
  };
  const submit = () => body.trim() && onPost(body.trim());
  return (
    <form
      className="card markup-form"
      style={style}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <MentionTextarea
        rows={3}
        autoFocus
        placeholder="Comment on this area… type @ to mention someone"
        value={body}
        onChange={setBody}
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
        }}
        ariaLabel="Comment on the highlighted area"
        // The form sits below the area unless it's near the bottom; suggestions follow it into the open space.
        menuPlacement={below ? "below" : "above"}
      />
      <div className="row" style={{ justifyContent: "flex-end", marginTop: 6 }}>
        <button type="button" className="btn sm ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn sm primary" disabled={!body.trim() || pending}>
          Comment
        </button>
      </div>
    </form>
  );
}
