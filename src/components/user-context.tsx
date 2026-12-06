"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { PermState, RoleKey } from "@/lib/domain";
import type { Catalog } from "@/lib/data/queries";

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

export type Person = { id: string; name: string; email: string; roles: RoleKey[]; active: boolean; lastActive: string | null };
type Directory = { list: Person[]; get: (id: string | null | undefined) => Person | undefined };

const Ctx = createContext<CurrentUser | null>(null);
const DirCtx = createContext<Directory>({ list: [], get: () => undefined });
const CatalogCtx = createContext<Catalog>({ products: [], affiliates: [] });

export function UserProvider({
  user,
  users = [],
  catalog = { products: [], affiliates: [] },
  children,
}: {
  user: UserData;
  users?: Person[];
  catalog?: Catalog;
  children: ReactNode;
}) {
  const value = useMemo<CurrentUser>(
    () => ({
      ...user,
      role: user.roles[0] ?? "SUB",
      can: (perm) => user.perms[perm] ?? "off",
    }),
    [user],
  );
  const dir = useMemo<Directory>(() => {
    const byId = new Map(users.map((u) => [u.id, u]));
    return { list: users, get: (id) => (id ? byId.get(id) : undefined) };
  }, [users]);
  return (
    <Ctx.Provider value={value}>
      <DirCtx.Provider value={dir}>
        <CatalogCtx.Provider value={catalog}>{children}</CatalogCtx.Provider>
      </DirCtx.Provider>
    </Ctx.Provider>
  );
}

/** Active products and affiliates, from the database. */
export function useCatalog(): Catalog {
  return useContext(CatalogCtx);
}

/** Everyone in the org, for names and avatars. */
export function useDirectory(): Directory {
  return useContext(DirCtx);
}

export function useCurrentUser(): CurrentUser {
  const u = useContext(Ctx);
  if (!u) throw new Error("useCurrentUser must be used inside <UserProvider>");
  return u;
}
