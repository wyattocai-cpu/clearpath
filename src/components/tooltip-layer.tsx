"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * One branded tooltip for the whole app.
 *
 * It shows for anything with `data-tip`, for anything with a `title` (the title moves to
 * `data-tip` on first hover, so the browser's own tooltip never doubles up), and for icon-only
 * buttons and links, which show their accessible label. Hover shows it after a short delay
 * (instantly while moving between tooltips); keyboard focus shows it at once. Esc, a click,
 * scrolling or leaving hides it.
 */
const SELECTOR = "[data-tip], [title], button[aria-label], a[aria-label], [role='tab'][aria-label]";
const SHOW_AFTER_MS = 400;
const WARM_FOR_MS = 400;
const GAP = 8;
const EDGE = 8;

function tipFor(el: HTMLElement): string | null {
  const title = el.getAttribute("title");
  if (title !== null) {
    el.removeAttribute("title");
    if (title) {
      el.dataset.tip = title;
      // The title may have been the only accessible name of an icon-only control.
      if (!el.getAttribute("aria-label") && !el.textContent?.trim()) el.setAttribute("aria-label", title);
    }
  }
  if (el.dataset.tip) return el.dataset.tip;
  const iconOnly = !el.textContent?.trim();
  return iconOnly ? el.getAttribute("aria-label") : null;
}

function target(node: EventTarget | null): HTMLElement | null {
  if (!(node instanceof Element)) return null;
  const el = node.closest<HTMLElement>(SELECTOR);
  // Tooltips inside an open menu or the tooltip itself would just get in the way.
  if (!el || el.closest(".tooltip")) return null;
  return el;
}

type Tip = { text: string; rect: DOMRect };

export function TooltipLayer() {
  const [tip, setTip] = useState<Tip | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number; below: boolean } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  // Hide on navigation (adjusting state to a changed prop, during render).
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    setTip(null);
  }

  useEffect(() => {
    let timer: number | undefined;
    let current: HTMLElement | null = null;
    let lastHidden = 0;

    const show = (el: HTMLElement, now: boolean) => {
      const text = tipFor(el);
      if (!text) return;
      window.clearTimeout(timer);
      current = el;
      const go = () => {
        if (current !== el || !el.isConnected) return;
        setTip({ text, rect: el.getBoundingClientRect() });
      };
      if (now || Date.now() - lastHidden < WARM_FOR_MS) go();
      else timer = window.setTimeout(go, SHOW_AFTER_MS);
    };
    const hide = () => {
      window.clearTimeout(timer);
      if (current) lastHidden = Date.now();
      current = null;
      setTip(null);
    };

    const onOver = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const el = target(e.target);
      if (el === current) return;
      if (!el) return hide();
      show(el, false);
    };
    const onOut = (e: PointerEvent) => {
      if (!current) return;
      const to = e.relatedTarget;
      if (to instanceof Node && current.contains(to)) return;
      hide();
    };
    const onFocus = (e: FocusEvent) => {
      const el = target(e.target);
      if (el && el.matches(":focus-visible")) show(el, true);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && hide();

    document.addEventListener("pointerover", onOver);
    document.addEventListener("pointerout", onOut);
    document.addEventListener("pointerdown", hide, true);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", hide);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("pointerout", onOut);
      document.removeEventListener("pointerdown", hide, true);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, []);

  // Place it above the control (below if there's no room), kept inside the window.
  useLayoutEffect(() => {
    if (!tip || !box.current) {
      setPos(null);
      return;
    }
    const { width, height } = box.current.getBoundingClientRect();
    const r = tip.rect;
    const below = r.top - height - GAP < EDGE;
    const left = Math.min(Math.max(r.left + r.width / 2 - width / 2, EDGE), window.innerWidth - width - EDGE);
    const top = below ? r.bottom + GAP : r.top - height - GAP;
    setPos({ left, top, below });
  }, [tip]);

  if (!tip) return null;
  return (
    <div
      ref={box}
      className={`tooltip${pos?.below ? " below" : ""}`}
      role="tooltip"
      style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: -9999 }}
    >
      {tip.text}
    </div>
  );
}
