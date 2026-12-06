"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Bell,
  FolderOpen,
  Inbox,
  LibraryBig,
  ListChecks,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Repeat2,
  ShieldCheck,
} from "lucide-react";
import { Avatar } from "@/components/kit";
import { FilterInput } from "@/components/filter-input";
import { useCurrentUser } from "@/components/user-context";
import { type AssetIndexItem, OpenAssetDialog, requestOpenAsset, useRecentAssets } from "@/components/shell/open-asset";
import { signOut } from "@/lib/auth/actions";
import { APP_NAME } from "@/lib/current-user";
import { markNotificationsRead } from "@/lib/actions/notifications";
import type { NotificationItem } from "@/lib/data/queries";
import { isSubmitterOnly, roleName } from "@/lib/domain";
import { useStored } from "@/lib/use-stored";
import { LogoMark } from "@/components/logo-mark";

type NavItem = { href: string; label: string; icon: ReactNode; match: (p: string) => boolean };

/** Submitters and affiliates: their submissions, their workspace, the submission form and the Library. */
function submitterNav(lastAsset: string | undefined): NavItem[] {
  return [
    { href: "/submissions", label: "Submissions", icon: <Inbox size={16} />, match: (p) => p.startsWith("/submissions") },
    {
      href: lastAsset ? `/assets/${lastAsset}` : "/workspace",
      label: "Workspace",
      icon: <FolderOpen size={16} />,
      match: (p) => p.startsWith("/assets") || p.startsWith("/workspace"),
    },
    { href: "/submit", label: "New", icon: <Plus size={16} />, match: (p) => p === "/submit" },
    { href: "/library", label: "Library", icon: <LibraryBig size={16} />, match: (p) => p.startsWith("/library") },
  ];
}

/** Reviewers and approvers. Workspace reopens the last asset you had open; Permissions is for admins only. */
function navFor(isAdmin: boolean, pitfalls: boolean, lastAsset: string | undefined): NavItem[] {
  return [
    { href: "/", label: "Queue", icon: <ListChecks size={16} />, match: (p) => p === "/" },
    {
      href: lastAsset ? `/assets/${lastAsset}` : "/workspace",
      label: "Workspace",
      icon: <FolderOpen size={16} />,
      match: (p) => p.startsWith("/assets") || p.startsWith("/workspace"),
    },
    { href: "/library", label: "Library", icon: <LibraryBig size={16} />, match: (p) => p.startsWith("/library") },
    ...(pitfalls ? [{ href: "/pitfalls", label: "Pitfalls", icon: <Repeat2 size={16} />, match: (p: string) => p.startsWith("/pitfalls") }] : []),
    ...(isAdmin
      ? [{ href: "/admin/permissions", label: "Permissions", icon: <ShieldCheck size={16} />, match: (p: string) => p.startsWith("/admin") }]
      : []),
  ];
}

export function Shell({
  children,
  queueCount,
  notifications = [],
  unreadCount,
  assets = [],
}: {
  children: ReactNode;
  queueCount?: number;
  notifications?: NotificationItem[];
  /** Total unread (the list only holds the latest few). */
  unreadCount?: number;
  assets?: AssetIndexItem[];
}) {
  const me = useCurrentUser();
  const pathname = usePathname();
  const [recent] = useRecentAssets();
  const assetNames = Object.fromEntries(assets.map((a) => [a.id, a.name]));
  const submitter = isSubmitterOnly(me.roles);
  const lastAsset = recent.find((id) => id in assetNames);
  const NAV = submitter ? submitterNav(lastAsset) : navFor(me.can("admin.permissions") === "on", me.can("pitfall.propose") === "on" || me.can("pitfall.approve") === "on", lastAsset);
  const isWorkspace = pathname.startsWith("/assets/");
  const [pref, setPref] = useStored<"collapsed" | "expanded">(
    isWorkspace ? "cp.sidebar.workspace" : "cp.sidebar.default",
    isWorkspace ? "collapsed" : "expanded",
  );
  const collapsed = pref === "collapsed";

  return (
    <div className="shell" data-collapsed={collapsed}>
      <aside className="shell-sidebar" aria-label="Primary">
        <Link href="/" className="sidebar-logo" aria-label={`${APP_NAME} home`}>
          <span className="logo-mark">
            <LogoMark size={18} />
          </span>
          <span className="logo-word hide-collapsed">{APP_NAME}</span>
        </Link>
        <nav className="sidebar-nav">
          {NAV.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              className="nav-link"
              aria-current={item.match(pathname) ? "page" : undefined}
              title={collapsed ? item.label : undefined}
            >
              {item.icon}
              <span className="hide-collapsed">{item.label}</span>
              {(item.href === "/" || item.href === "/submissions") && queueCount ? <span className="count small hide-collapsed">{queueCount}</span> : null}
            </Link>
          ))}
        </nav>
        <div className="sidebar-spacer" />
        <button
          type="button"
          className="sidebar-toggle"
          onClick={() => setPref(collapsed ? "expanded" : "collapsed")}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          <span className="hide-collapsed">Collapse</span>
        </button>
        <div className="sidebar-user">
          <Link href="/profile" className="sidebar-profile" title="Your profile" aria-current={pathname === "/profile" ? "page" : undefined}>
            <Avatar name={me.name} lg />
            <div className="hide-collapsed" style={{ minWidth: 0, flex: 1 }}>
              <div className="strong">{me.name}</div>
              <div className="role">{roleName(me.role)}</div>
            </div>
          </Link>
          <form action={signOut} className="hide-collapsed">
            <button type="submit" className="sidebar-toggle" aria-label="Sign out" title="Sign out" style={{ padding: "0 6px" }}>
              <LogOut size={14} />
            </button>
          </form>
        </div>
      </aside>

      <header className="shell-topbar">
        <TopbarTitle pathname={pathname} assetNames={assetNames} />
        <GlobalSearch />
        <Notifications items={notifications} unreadTotal={unreadCount} />
      </header>

      <main className="shell-main">{children}</main>
      <OpenAssetDialog assets={assets} />
    </div>
  );
}

function TopbarTitle({ pathname, assetNames }: { pathname: string; assetNames: Record<string, string> }) {
  if (pathname.startsWith("/assets/")) {
    const id = pathname.split("/")[2];
    return (
      <nav className="topbar-title" aria-label="Breadcrumb">
        <Link href="/workspace" className="link">Workspace</Link>
        <span className="muted">/</span>
        <span>{assetNames[id] ?? id}</span>
        <button type="button" className="btn sm ghost" onClick={requestOpenAsset} title="Open another asset (⌘K)">
          <FolderOpen size={13} /> Open…
        </button>
      </nav>
    );
  }
  if (pathname.startsWith("/admin")) {
    return (
      <nav className="topbar-title" aria-label="Breadcrumb">
        <span className="link">Admin</span>
        <span className="muted">/</span>
        <span>Permissions</span>
      </nav>
    );
  }
  const title = pathname === "/submissions" ? "Submissions" : pathname === "/workspace" ? "Workspace" : pathname === "/profile" ? "Profile" : pathname === "/submit" ? "New submission" : pathname.startsWith("/library") ? "Library" : "Queue";
  return <div className="topbar-title">{title}</div>;
}

function GlobalSearch() {
  const router = useRouter();
  const [q, setQ] = useState("");
  return (
    <FilterInput
      className="topbar-search"
      value={q}
      onChange={setQ}
      placeholder="Search assets, or approver:, submitter:, stage:…"
      label="Search assets"
      onSubmit={(term) => {
        // An asset code jumps straight to its workspace; anything else searches the Library.
        router.push(/^AST-\d+$/i.test(term) ? `/assets/${term.toUpperCase()}` : `/library?q=${encodeURIComponent(term)}`);
        setQ("");
      }}
    />
  );
}

function Notifications({ items, unreadTotal }: { items: NotificationItem[]; unreadTotal?: number }) {
  const unread = unreadTotal ?? items.filter((n) => !n.read).length;
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        type="button"
        className={`icon-btn ${unread ? "dot" : ""}`}
        aria-label={`Notifications (${unread} unread)`}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Bell size={15} />
      </button>
      {open && (
        <div className="menu" style={{ right: 0, top: "calc(100% + 6px)", width: 320 }} role="menu">
          <div className="row" style={{ padding: "4px 8px 6px" }}>
            <span className="strong">Notifications</span>
            {unread > 0 && (
              <button type="button" className="link small" style={{ marginLeft: "auto" }} onClick={() => markNotificationsRead()}>
                Mark all read
              </button>
            )}
          </div>
          {items.length === 0 && <p className="muted small" style={{ padding: 8 }}>You’re all caught up.</p>}
          {items.map((n) => (
            <Link
              key={n.id}
              href={n.href ?? "/"}
              onClick={() => {
                setOpen(false);
                if (!n.read) markNotificationsRead(n.id);
              }}
              className={`notif-item ${n.read ? "read" : ""}`}
              role="menuitem"
            >
              <span className="section-label">{n.kind}</span>
              <span>{n.text}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

