"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { saveCheckResults } from "@/lib/actions/review";
import type { ChecklistItem } from "@/lib/data/detail";
import type { CheckResult } from "@/lib/domain";

type Quick = Exclude<CheckResult, "fail">;
/** What the user chose, and the saved value it was chosen over (to tell when the server catches up or moves). */
type Override = { result: CheckResult; over: CheckResult };

const SAVE_AFTER_MS = 500;
const REFRESH_AFTER_MS = 1500;

/**
 * Checklist results that change on screen at once and save in the background.
 *
 * Clicks update local state immediately. After a short pause the latest choice per item goes to the
 * database in one request (back-and-forth that ends where it started sends nothing). One save runs
 * at a time, so results can't land out of order. If a save fails, those items go back to what's
 * saved and `onError` explains. Once things go quiet, the page refreshes once to pick up anything
 * the server derived (audit entries). Call `flush()` before anything that depends on the checklist.
 */
export function useChecklist(serverItems: ChecklistItem[], onError: (message: string) => void) {
  const router = useRouter();
  const [overrides, setOverrides] = useState<Record<string, Override>>({});
  // Saved results as last rendered, for event handlers (kept current by the effect below).
  const server = useRef(new Map<string, CheckResult>());
  const serverMap = new Map(serverItems.map((i) => [i.id, i.result]));
  useEffect(() => {
    server.current = serverMap;
  });

  // Latest choice per item not yet sent; last value known saved; the save in flight.
  const queued = useRef(new Map<string, Quick>());
  const saved = useRef(new Map<string, CheckResult>());
  const inflight = useRef<Promise<void> | null>(null);
  const saveTimer = useRef<number | undefined>(undefined);
  const refreshTimer = useRef<number | undefined>(undefined);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  });

  const savedValue = (id: string) => saved.current.get(id) ?? server.current.get(id) ?? "pending";

  /** An override shows until the server's value moves off the one it was chosen over. */
  const resultOf = useCallback(
    (item: ChecklistItem): CheckResult => {
      const o = overrides[item.id];
      return o && o.over === item.result ? o.result : item.result;
    },
    [overrides],
  );

  const choose = useCallback((id: string, result: CheckResult) => {
    setOverrides((all) => {
      const current = server.current.get(id) ?? "pending";
      const prev = all[id];
      return { ...all, [id]: { result, over: prev && prev.over === current ? prev.over : current } };
    });
  }, []);

  const send = useCallback(async (): Promise<void> => {
    const batch = [...queued.current].filter(([id, r]) => r !== savedValue(id));
    queued.current.clear();
    if (!batch.length) return;
    const res = await saveCheckResults(batch.map(([id, result]) => ({ id, result })));
    if (res.ok) {
      for (const [id, r] of batch) saved.current.set(id, r);
      window.clearTimeout(refreshTimer.current);
      refreshTimer.current = window.setTimeout(() => router.refresh(), REFRESH_AFTER_MS);
    } else {
      // Put those items back to what's actually saved, unless they've been changed again since.
      setOverrides((all) => {
        const next = { ...all };
        for (const [id] of batch) if (!queued.current.has(id)) delete next[id];
        return next;
      });
      onErrorRef.current(res.error);
    }
  }, [router]);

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
      for (const c of changes) {
        choose(c.id, c.result);
        queued.current.set(c.id, c.result);
      }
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
      choose(id, "fail");
      await flush();
      const res = await save();
      if (res.ok) saved.current.set(id, "fail");
      else
        setOverrides((all) => {
          const next = { ...all };
          delete next[id];
          return next;
        });
      return res;
    },
    [choose, flush],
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
