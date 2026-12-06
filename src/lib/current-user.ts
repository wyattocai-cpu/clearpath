import { CURRENT_USER_ID, type PermState, can, getUser } from "@/lib/mock-data";

export const APP_NAME = "Clearpath";

/** The signed-in user. Hard-coded until Supabase Auth is wired up. */
const user = getUser(CURRENT_USER_ID)!;

export const currentUser = {
  ...user,
  role: user.roles[0],
  can: (perm: string): PermState => can(perm, user.roles[0]),
};
