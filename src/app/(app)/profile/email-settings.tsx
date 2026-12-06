"use client";

import { useState, useTransition } from "react";
import { setEmailEnabled } from "@/lib/actions/notifications";
import { NOTIFICATION_KINDS, type NotificationKind } from "@/lib/notifications";

/** "Email me when…" switches, one per notification kind relevant to this person. Saves on change. */
export function EmailSettings({ kinds, muted, address }: { kinds: NotificationKind[]; muted: string[]; address: string }) {
  const [off, setOff] = useState(() => new Set(muted));
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const toggle = (k: NotificationKind, enabled: boolean) => {
    setOff((s) => {
      const next = new Set(s);
      if (enabled) next.delete(k);
      else next.add(k);
      return next;
    });
    startTransition(async () => {
      const r = await setEmailEnabled(k, enabled);
      if (!r.ok) {
        setError(r.error);
        setOff((s) => {
          const back = new Set(s);
          if (enabled) back.add(k);
          else back.delete(k);
          return back;
        });
      } else setError(null);
    });
  };

  return (
    <section className="card email-settings" id="email">
      <div className="row" style={{ marginBottom: 4 }}>
        <h3>Email notifications</h3>
        <span className="small muted">Sent to {address}. Everything also appears in the bell.</span>
      </div>
      {error && (
        <div className="banner fail" role="alert" style={{ margin: "8px 0" }}>
          {error}
        </div>
      )}
      <ul>
        {kinds.map((k) => {
          const on = !off.has(k);
          return (
            <li key={k}>
              <button type="button" className="email-setting" role="switch" aria-checked={on} onClick={() => toggle(k, !on)}>
                <span>Email me when {NOTIFICATION_KINDS[k].setting}</span>
                <span className="toggle" aria-hidden aria-checked={on} />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
