import { notFound } from "next/navigation";
import { listAssets } from "@/lib/data/queries";
import { Workspace } from "./workspace";

export default async function AssetPage({ params }: PageProps<"/assets/[assetId]">) {
  const { assetId } = await params;
  const asset = (await listAssets()).find((a) => a.id === assetId.toUpperCase());
  if (!asset) notFound();
  return <Workspace key={asset.id} asset={asset} />;
}
