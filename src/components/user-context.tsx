"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { PermState, RoleKey } from "@/lib/mock-data";

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  roles: RoleKey[];
  /** Primary role, shown in the sidebar and used for button labels. */
  role: RoleKey;
  can: (perm: string) => PermState;
};

type UserData = { id: string; name: string; email: string; roles: RoleKey[]; perms: Record<string, PermState> };

const Ctx = createContext<CurrentUser | null>(null);

export function UserProvider({ user, children }: { user: UserData; children: ReactNode }) {
  const value = useMemo<CurrentUser>(
    () => ({
      ...user,
      role: user.roles[0] ?? "SUB",
      can: (perm) => user.perms[perm] ?? "off",
    }),
    [user],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCurrentUser(): CurrentUser {
  const u = useContext(Ctx);
  if (!u) throw new Error("useCurrentUser must be used inside <UserProvider>");
  return u;
}
