import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ASSETS, getAsset } from "@/lib/mock-data";
import { Workspace } from "./workspace";

export function generateStaticParams() {
  return ASSETS.map((a) => ({ assetId: a.id }));
}

export async function generateMetadata({ params }: PageProps<"/assets/[assetId]">): Promise<Metadata> {
  const { assetId } = await params;
  return { title: `${getAsset(assetId)?.name ?? assetId} · Clearpath` };
}

export default async function AssetPage({ params }: PageProps<"/assets/[assetId]">) {
  const { assetId } = await params;
  const asset = getAsset(assetId);
  if (!asset) notFound();
  return <Workspace key={asset.id} asset={asset} />;
}
