"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { saveCheckResults } from "@/lib/actions/review";
import type { ChecklistItem } from "@/lib/data/detail";
import type { CheckResult } from "@/lib/domain";

type Quick = Exclude<CheckResult, "fail">;
/**
 * The user's choice for an item. `seq` changes with every choice, so a save only marks the choice
 * it actually sent as saved. A choice stays on screen until the server shows that same value:
 * a refresh that left before the last save landed can't flip it back.
 */
type Choice = { result: CheckResult; seq: number; saved: boolean };

const SAVE_AFTER_MS = 500;
const REFRESH_AFTER_MS = 1500;

/**
 * Checklist results that change on screen at once and save in the background.
 *
 * Clicks update local state immediately. After a short pause the latest choice per item goes to the
 * database in one request (back-and-forth that ends where it started sends nothing). One save runs
 * at a time, so results can't land out of order. If a save fails, those items go back to what's
 * saved and `onError` explains. Once nothing is waiting or saving, the page refreshes once to pick
 * up what the server derived (audit entries). Call `flush()` before anything that depends on the
 * checklist.
 */
export function useChecklist(serverItems: ChecklistItem[], onError: (message: string) => void) {
  const router = useRouter();
  const [choices, setChoices] = useState<Record<string, Choice>>({});

  // When the server's results change, drop saved choices it has caught up with.
  const serverKey = serverItems.map((i) => `${i.id}:${i.result}`).join("|");
  const [seenKey, setSeenKey] = useState(serverKey);
  if (serverKey !== seenKey) {
    setSeenKey(serverKey);
    const byId = new Map(serverItems.map((i) => [i.id, i.result]));
    setChoices((all) => {
      const next = { ...all };
      for (const [id, c] of Object.entries(all)) if (c.saved && byId.get(id) === c.result) delete next[id];
      return next;
    });
  }

  // Saved results as last rendered, for event handlers.
  const server = useRef(new Map<string, CheckResult>());
  const serverMap = new Map(serverItems.map((i) => [i.id, i.result]));
  useEffect(() => {
    server.current = serverMap;
  });

  // Latest choice per item not yet sent (with its seq); last value known saved; the save in flight.
  const queued = useRef(new Map<string, { result: Quick; seq: number }>());
  const saved = useRef(new Map<string, CheckResult>());
  const inflight = useRef<Promise<void> | null>(null);
  const seq = useRef(0);
  const saveTimer = useRef<number | undefined>(undefined);
  const refreshTimer = useRef<number | undefined>(undefined);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  });

  const resultOf = useCallback((item: ChecklistItem): CheckResult => choices[item.id]?.result ?? item.result, [choices]);

  const choose = useCallback((id: string, result: CheckResult): number => {
    const n = ++seq.current;
    setChoices((all) => ({ ...all, [id]: { result, seq: n, saved: false } }));
    return n;
  }, []);

  /** Mark these choices saved, unless the item was changed again since. */
  const markSaved = useCallback((sent: [string, number][]) => {
    setChoices((all) => {
      const next = { ...all };
      for (const [id, n] of sent) if (next[id]?.seq === n) next[id] = { ...next[id], saved: true };
      return next;
    });
  }, []);

  /** Refresh once nothing is waiting or saving, so the snapshot includes every save. */
  const scheduleRefresh = useCallback(() => {
    window.clearTimeout(refreshTimer.current);
    const tick = () => {
      if (queued.current.size || inflight.current) refreshTimer.current = window.setTimeout(tick, REFRESH_AFTER_MS);
      else router.refresh();
    };
    refreshTimer.current = window.setTimeout(tick, REFRESH_AFTER_MS);
  }, [router]);

  const send = useCallback(async (): Promise<void> => {
    const all = [...queued.current];
    queued.current.clear();
    const savedValue = (id: string) => saved.current.get(id) ?? server.current.get(id) ?? "pending";
    // Nothing to send for an item already saved with that value; its choice still counts as saved.
    const unchanged = all.filter(([id, q]) => q.result === savedValue(id));
    const batch = all.filter(([id, q]) => q.result !== savedValue(id));
    if (unchanged.length) markSaved(unchanged.map(([id, q]) => [id, q.seq]));
    if (!batch.length) return;
    const res = await saveCheckResults(batch.map(([id, q]) => ({ id, result: q.result })));
    if (res.ok) {
      for (const [id, q] of batch) saved.current.set(id, q.result);
      markSaved(batch.map(([id, q]) => [id, q.seq]));
      scheduleRefresh();
    } else {
      // Put those items back to what's actually saved, unless they've been changed again since.
      setChoices((current) => {
        const next = { ...current };
        for (const [id, q] of batch) if (next[id]?.seq === q.seq) delete next[id];
        return next;
      });
      onErrorRef.current(res.error);
    }
  }, [markSaved, scheduleRefresh]);

  /** Send everything queued now, after any save already in flight. */
  const flush = useCallback((): Promise<void> => {
    window.clearTimeout(saveTimer.current);
    const run = (inflight.current ?? Promise.resolve()).then(send);
    const tracked = run.finally(() => {
      if (inflight.current === tracked) inflight.current = null;
    });
    inflight.current = tracked;
    return tracked;
  }, [send]);

  /** Change results (pass / n/a / unchecked): on screen now, saved shortly. */
  const set = useCallback(
    (changes: { id: string; result: Quick }[], opts: { now?: boolean } = {}) => {
      for (const c of changes) queued.current.set(c.id, { result: c.result, seq: choose(c.id, c.result) });
      window.clearTimeout(saveTimer.current);
      if (opts.now) void flush();
      else saveTimer.current = window.setTimeout(() => void flush(), SAVE_AFTER_MS);
    },
    [choose, flush],
  );

  /** A failure (with its note) saves through its own action; show it now and keep the queue in order. */
  const markFailed = useCallback(
    async <T extends { ok: boolean }>(id: string, save: () => Promise<T>): Promise<T> => {
      queued.current.delete(id);
      const n = choose(id, "fail");
      await flush();
      const res = await save();
      if (res.ok) {
        saved.current.set(id, "fail");
        markSaved([[id, n]]);
      } else
        setChoices((all) => {
          const next = { ...all };
          if (next[id]?.seq === n) delete next[id];
          return next;
        });
      return res;
    },
    [choose, flush, markSaved],
  );

  // Don't drop unsaved clicks when leaving the page.
  useEffect(
    () => () => {
      window.clearTimeout(refreshTimer.current);
      if (queued.current.size) void flush();
    },
    [flush],
  );

  return { resultOf, set, markFailed, flush };
}
