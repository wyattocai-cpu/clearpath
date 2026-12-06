import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { listAssets } from "@/lib/data/queries";
import { isSubmitterOnly } from "@/lib/mock-data";
import { QueueView } from "./queue-view";

export default async function QueuePage() {
  const user = await getSessionUser();
  // Submitters aren't working a queue; they track their own submissions.
  if (user && isSubmitterOnly(user.roles)) redirect("/submissions");
  const assets = await listAssets();
  return <QueueView assets={assets} />;
}
