import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Shell } from "@/components/shell/shell";
import { UserProvider } from "@/components/user-context";
import { getSessionUser } from "@/lib/auth/session";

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
  return (
    <UserProvider user={user}>
      <Shell>{children}</Shell>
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
