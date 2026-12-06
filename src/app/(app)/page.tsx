import { listAssets } from "@/lib/data/queries";
import { QueueView } from "./queue-view";

export default async function QueuePage() {
  const assets = await listAssets();
  return <QueueView assets={assets} />;
}
