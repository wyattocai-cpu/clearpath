import type { Metadata } from "next";
import { getSessionUser } from "@/lib/auth/session";
import { listAssets } from "@/lib/data/queries";
import { SubmissionsView } from "./submissions-view";

export const metadata: Metadata = { title: "Submissions · Clearpath" };

export default async function SubmissionsPage() {
  const [user, assets] = await Promise.all([getSessionUser(), listAssets()]);
  const mine = assets.filter((a) => a.ownerId === user?.id);
  return <SubmissionsView assets={mine} />;
}
