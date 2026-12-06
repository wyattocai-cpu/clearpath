"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BookOpen, CircleHelp, Keyboard, Mail, Repeat2, Search, Workflow, X } from "lucide-react";
import { useCurrentUser } from "@/components/user-context";
import { isSubmitterOnly, STAGE_HELP, STAGES, stageLabel, type RoleKey } from "@/lib/domain";

type Section = "guide" | "workflow" | "search" | "shortcuts";

const SECTIONS: { key: Section; label: string; short: string; icon: typeof BookOpen }[] = [
  { key: "guide", label: "Quick guide", short: "Guide", icon: BookOpen },
  { key: "workflow", label: "How a review moves", short: "Workflow", icon: Workflow },
  { key: "search", label: "Searching and filters", short: "Search", icon: Search },
  { key: "shortcuts", label: "Keyboard shortcuts", short: "Shortcuts", icon: Keyboard },
];

/** The steps that matter for someone's main role. */
function guideFor(role: RoleKey, submitterOnly: boolean): { title: string; steps: ReactNode[] } {
  if (submitterOnly)
    return {
      title: "Getting an asset approved",
      steps: [
        <>Start a <strong>New submission</strong> and upload the file. The AI check flags likely problems before a reviewer sees it: fix them, or explain why they’re fine.</>,
        <>Follow it on <strong>My submissions</strong>. If it has waited too long, <strong>Nudge</strong> reminds the reviewer (once a day).</>,
        <>If a reviewer requests changes, you’ll get an email. Open it to see the note and the failing items, then <strong>Upload new version</strong>. It goes straight back to the same reviewer.</>,
        <>When it’s approved you’ll get an email, and it’s ready to publish.</>,
      ],
    };
  switch (role) {
    case "LEG":
      return {
        title: "Handling escalations",
        steps: [
          <>Reviewers escalate assets that need a legal view. You’re emailed, and they appear in the <strong>Escalation</strong> column of the Queue.</>,
          <>Read the reason at the top of the asset, the checklist and the comments. Comment and <strong>@mention</strong> the reviewer if you need more.</>,
          <><strong>Resolve</strong> to send it back to the reviewer, or on to final sign-off.</>,
          <>You can pull a published asset from market at any time.</>,
        ],
      };
    case "PRN":
      return {
        title: "Giving final sign-off",
        steps: [
          <>When a reviewer approves an asset, it comes to you for <strong>final sign-off</strong>. You’re emailed, and it’s in <strong>Needs my review</strong>.</>,
          <>Check the asset and the completed checklist. <strong>Final sign-off</strong> asks you to confirm, then locks the version.</>,
          <>Something not right? <strong>Request changes</strong> or <strong>Escalate</strong> instead.</>,
          <>Approve or reject the <strong>Common pitfalls</strong> reviewers propose; approved ones guide submitters and the AI check.</>,
        ],
      };
    case "BRD":
      return {
        title: "Brand review",
        steps: [
          <>Open any asset in review and check it against brand guidelines.</>,
          <>Comment on the asset, or highlight an area and comment on that. <strong>@mention</strong> the reviewer to get their attention.</>,
          <>Give <strong>Brand approval</strong> when it’s right. Final sign-off stays with the principal.</>,
        ],
      };
    case "ADM":
      return {
        title: "Running Clearpath",
        steps: [
          <><strong>Permissions</strong> sets what each role can do. Separation-of-duties rules are fixed, even for admins.</>,
          <>Publish approved assets, and pull published ones from market.</>,
          <>Everything is recorded: export any asset’s audit trail from its <strong>Audit</strong> tab.</>,
        ],
      };
    default:
      return {
        title: "Reviewing an asset",
        steps: [
          <>New submissions wait in the <strong>Submitted</strong> column of the Queue. Open one and choose <strong>Assign to me and start review</strong>.</>,
          <>Work through the checklist: <strong>✓</strong> pass, <strong>✕</strong> fail (with a note), <strong>–</strong> not applicable. <strong>Check all</strong> marks everything as passed.</>,
          <>Comment, highlight an area of the asset, or <strong>@mention</strong> someone to bring them in.</>,
          <><strong>Approve</strong> once every item is answered and none fail. Or <strong>Request changes</strong>, or <strong>Escalate</strong> to Legal.</>,
          <>Catch the same mistake again and again? Mark a failed item as a <strong>common pitfall</strong>.</>,
        ],
      };
  }
}

const SEARCH_EXAMPLES: [string, string][] = [
  ["assignee:me", "Assigned to you"],
  ["stage:checklist risk:high", "High-risk assets in checklist review"],
  ["submitter:dana", "Submitted by anyone called Dana"],
  ["channel:email,sms", "Either channel (commas mean “or”)"],
  ["-stage:published", "Leave out published assets (a leading - excludes)"],
  ["due:overdue", "Past their due date"],
  ["Spring*", "Names starting “Spring” (* and ? are wildcards)"],
  ["AST-2041", "Jump straight to that asset"],
];

const SHORTCUTS: [string, string][] = [
  ["⌘ K", "Open any asset"],
  ["?", "Open this help"],
  ["Esc", "Close a menu, dialog or the comment tool"],
  ["@", "Mention someone in a comment"],
  ["↑ ↓  Enter", "Move through and pick suggestions"],
  ["Tab", "Complete a search field"],
];

/** The help button in the top bar, its menu, and the help panel it opens. */
export function HelpMenu() {
  const me = useCurrentUser();
  const [menu, setMenu] = useState(false);
  const [panel, setPanel] = useState<Section | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const canSeePitfalls = me.can("pitfall.propose") !== "off" || me.can("pitfall.approve") !== "off";

  useEffect(() => {
    // "?" opens the help panel, unless you're typing.
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
      if (e.key === "?" && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setMenu(false);
        setPanel((p) => (p ? null : "guide"));
      } else if (e.key === "Escape") {
        setMenu(false);
        setPanel(null);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!menu) return;
    const onDoc = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [menu]);

  const open = (s: Section) => {
    setMenu(false);
    setPanel(s);
  };

  return (
    <>
      <div ref={ref} style={{ position: "relative" }}>
        <button type="button" className="icon-btn" aria-label="Help" aria-haspopup="menu" aria-expanded={menu} data-tip="Help (?)" onClick={() => setMenu((m) => !m)}>
          <CircleHelp size={15} />
        </button>
        {menu && (
          <div className="menu help-menu" role="menu" style={{ right: 0, top: "calc(100% + 6px)", width: 250 }}>
            <div className="menu-heading">Help</div>
            {SECTIONS.map(({ key, label, icon: Icon }) => (
              <button key={key} type="button" role="menuitem" onClick={() => open(key)}>
                <Icon size={14} aria-hidden /> {label}
                {key === "shortcuts" && <kbd className="help-kbd">?</kbd>}
              </button>
            ))}
            <div className="menu-divider" />
            {canSeePitfalls && (
              <Link href="/pitfalls" role="menuitem" className="help-menu-link" onClick={() => setMenu(false)}>
                <Repeat2 size={14} aria-hidden /> Common pitfalls
              </Link>
            )}
            <Link href="/profile#email" role="menuitem" className="help-menu-link" onClick={() => setMenu(false)}>
              <Mail size={14} aria-hidden /> Email notification settings
            </Link>
          </div>
        )}
      </div>
      {panel && <HelpPanel section={panel} onSection={setPanel} onClose={() => setPanel(null)} />}
    </>
  );
}

function HelpPanel({ section, onSection, onClose }: { section: Section; onSection: (s: Section) => void; onClose: () => void }) {
  const me = useCurrentUser();
  const guide = guideFor(me.role, isSubmitterOnly(me.roles));
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => close.current?.focus(), []);

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer help-panel" role="dialog" aria-modal="true" aria-label="Help">
        <div className="drawer-head">
          <h2>Help</h2>
          <button ref={close} type="button" className="icon-btn" aria-label="Close help" onClick={onClose} style={{ marginLeft: "auto" }}>
            <X size={15} />
          </button>
        </div>
        <div className="tabs help-tabs" role="tablist">
          {SECTIONS.map(({ key, short }) => (
            <button key={key} type="button" role="tab" className="tab" aria-selected={section === key} onClick={() => onSection(key)}>
              {short}
            </button>
          ))}
        </div>
        <div className="drawer-body help-body" role="tabpanel">
          {section === "guide" && (
            <>
              <h3>{guide.title}</h3>
              <ol className="help-steps">
                {guide.steps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
              <p className="small muted">
                Hover over any button or icon to see what it does. Press <kbd className="help-kbd">?</kbd> to open this help from anywhere.
              </p>
            </>
          )}
          {section === "workflow" && (
            <>
              <p className="muted">Every asset moves through these stages. Each version gets its own review.</p>
              <ol className="help-stages">
                {[...STAGES.map((s) => s.key), "expired" as const, "withdrawn" as const].map((s) => (
                  <li key={s}>
                    <span className="strong">{stageLabel(s)}</span>
                    <span className="muted">{STAGE_HELP[s]}</span>
                  </li>
                ))}
              </ol>
              <p className="small muted">Approval needs every checklist item answered (pass or not applicable) and none failing. Nobody can sign off their own submission.</p>
            </>
          )}
          {section === "search" && (
            <>
              <p className="muted">
                Type plain words to search names and IDs, or filter with <code>field:value</code>. Fields suggest themselves as you type.
              </p>
              <dl className="help-examples">
                {SEARCH_EXAMPLES.map(([q, what]) => (
                  <div key={q}>
                    <dt>
                      <code>{q}</code>
                    </dt>
                    <dd className="muted">{what}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
          {section === "shortcuts" && (
            <dl className="help-examples">
              {SHORTCUTS.map(([k, what]) => (
                <div key={k}>
                  <dt>
                    {k.split("  ").map((part) => (
                      <kbd key={part} className="help-kbd">
                        {part}
                      </kbd>
                    ))}
                  </dt>
                  <dd className="muted">{what}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </aside>
    </>
  );
}
