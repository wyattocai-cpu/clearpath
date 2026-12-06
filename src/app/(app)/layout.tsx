import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Shell } from "@/components/shell/shell";
import { UserProvider } from "@/components/user-context";
import { getSessionUser } from "@/lib/auth/session";
import { isSubmitterOnly } from "@/lib/mock-data";
import { listAssets, listNotifications, listUsers } from "@/lib/data/queries";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <AuthedShell>{children}</AuthedShell>
    </Suspense>
  );
}

async function AuthedShell({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  // The proxy already redirects signed-out requests; this covers expired sessions.
  if (!user) redirect("/login");
  const [users, notifications, assets] = await Promise.all([listUsers(), listNotifications(), listAssets()]);
  // Sidebar badge: reviewers see what needs their review; submitters see what needs their changes.
  const needsMyReview = isSubmitterOnly(user.roles)
    ? assets.filter((a) => a.ownerId === user.id && a.stage === "revisions").length
    : assets.filter((a) => a.assigneeId === user.id && ["triage", "checklist", "principal", "escalation"].includes(a.stage)).length;
  return (
    <UserProvider user={user} users={users}>
      <Shell queueCount={needsMyReview} notifications={notifications} assets={assets.map((a) => ({ id: a.id, name: a.name, stage: a.stage, product: a.product, channel: a.channel }))}>
        {children}
      </Shell>
    </UserProvider>
  );
}

function ShellFallback() {
  return (
    <div className="shell">
      <aside className="shell-sidebar" />
      <header className="shell-topbar" />
      <main className="shell-main" />
    </div>
  );
}
