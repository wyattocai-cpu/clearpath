"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Bell,
  LibraryBig,
  ListChecks,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  ShieldCheck,
} from "lucide-react";
import { Avatar } from "@/components/kit";
import { useCurrentUser } from "@/components/user-context";
import { signOut } from "@/lib/auth/actions";
import { APP_NAME } from "@/lib/current-user";
import { NOTIFICATIONS, getAsset, roleName } from "@/lib/mock-data";
import { useStored } from "@/lib/use-stored";

type NavItem = { href: string; label: string; icon: ReactNode; match: (p: string) => boolean };

const NAV: NavItem[] = [
  { href: "/", label: "Queue", icon: <ListChecks size={16} />, match: (p) => p === "/" || p.startsWith("/assets") },
  { href: "/submit", label: "New submission", icon: <Plus size={16} />, match: (p) => p === "/submit" },
  { href: "/library", label: "Library", icon: <LibraryBig size={16} />, match: (p) => p.startsWith("/library") },
  // Spec: admin only. Shown to every role during the wireframe pass so all pages are reachable.
  { href: "/admin/permissions", label: "Permissions", icon: <ShieldCheck size={16} />, match: (p) => p.startsWith("/admin") },
];

export function Shell({ children, queueCount }: { children: ReactNode; queueCount?: number }) {
  const me = useCurrentUser();
  const pathname = usePathname();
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
          <span className="logo-mark">CP</span>
          <span className="logo-word hide-collapsed">{APP_NAME}</span>
        </Link>
        <nav className="sidebar-nav">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="nav-link"
              aria-current={item.match(pathname) ? "page" : undefined}
              title={collapsed ? item.label : undefined}
            >
              {item.icon}
              <span className="hide-collapsed">{item.label}</span>
              {item.href === "/" && queueCount ? <span className="count small hide-collapsed">{queueCount}</span> : null}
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
          <Avatar name={me.name} lg />
          <div className="hide-collapsed" style={{ minWidth: 0, flex: 1 }}>
            <div className="strong">{me.name}</div>
            <div className="role">{roleName(me.role)}</div>
          </div>
          <form action={signOut} className="hide-collapsed">
            <button type="submit" className="sidebar-toggle" aria-label="Sign out" title="Sign out" style={{ padding: "0 6px" }}>
              <LogOut size={14} />
            </button>
          </form>
        </div>
      </aside>

      <header className="shell-topbar">
        <TopbarTitle pathname={pathname} />
        <GlobalSearch />
        <Notifications />
      </header>

      <main className="shell-main">{children}</main>
    </div>
  );
}

function TopbarTitle({ pathname }: { pathname: string }) {
  if (pathname.startsWith("/assets/")) {
    const id = pathname.split("/")[2];
    const asset = getAsset(id);
    return (
      <nav className="topbar-title" aria-label="Breadcrumb">
        <Link href="/" className="link">Queue</Link>
        <span className="muted">/</span>
        <span>{asset?.name ?? id}</span>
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
  const title = pathname === "/submit" ? "New submission" : pathname.startsWith("/library") ? "Library" : "Queue";
  return <div className="topbar-title">{title}</div>;
}

function GlobalSearch() {
  const router = useRouter();
  const [q, setQ] = useState("");
  return (
    <form
      className="topbar-search input-search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        const exact = getAsset(q.trim().toUpperCase());
        router.push(exact ? `/assets/${exact.id}` : `/library?q=${encodeURIComponent(q.trim())}`);
      }}
    >
      <Search size={14} />
      <input className="input" placeholder="Search assets, IDs, people…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search assets" />
    </form>
  );
}

function Notifications() {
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
      <button type="button" className="icon-btn dot" aria-label="Notifications (4 unread)" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Bell size={15} />
      </button>
      {open && (
        <div className="menu" style={{ right: 0, top: "calc(100% + 6px)", width: 320 }} role="menu">
          {NOTIFICATIONS.map((n) => (
            <Link key={n.id} href={n.href} onClick={() => setOpen(false)} className="notif-item" role="menuitem">
              <span className="label">{n.kind}</span>
              <span>{n.text}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

