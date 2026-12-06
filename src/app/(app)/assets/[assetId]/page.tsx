import { notFound } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { getAssetDetail } from "@/lib/data/detail";
import { Workspace } from "./workspace";

export default async function AssetPage({ params }: PageProps<"/assets/[assetId]">) {
  const { assetId } = await params;
  const user = await getSessionUser();
  const detail = await getAssetDetail(assetId.toUpperCase(), (user?.perms["audit.export"] ?? "off") !== "off");
  if (!detail) notFound();
  return <Workspace key={detail.asset.id} detail={detail} />;
}
