import type { Metadata } from "next";
import { listAssets } from "@/lib/data/queries";
import { getSessionUser } from "@/lib/auth/session";
import { isSubmitterOnly } from "@/lib/mock-data";
import { WorkspaceHome } from "./workspace-home";

export const metadata: Metadata = { title: "Workspace · Clearpath" };

export default async function WorkspacePage() {
  const [assets, user] = await Promise.all([listAssets(), getSessionUser()]);
  const submitter = !!user && isSubmitterOnly(user.roles);
  // Reviewers: what's assigned to them. Submitters: their assets waiting on changes.
  const mine = assets
    .filter((a) =>
      submitter ? a.ownerId === user.id && a.stage === "revisions" : a.assigneeId === user?.id && ["triage", "checklist", "principal", "escalation"].includes(a.stage),
    )
    .map((a) => ({ id: a.id, name: a.name, stage: a.stage, product: a.product, channel: a.channel }));
  const index = assets.map((a) => ({ id: a.id, name: a.name, stage: a.stage, product: a.product, channel: a.channel }));
  return <WorkspaceHome assets={index} mine={mine} mineLabel={submitter ? "Needs your changes" : "Needs my review"} />;
}
