import { listAssets } from "@/lib/data/queries";
import { KeyedLibrary } from "./keyed";

export default async function LibraryPage() {
  const assets = await listAssets();
  return <KeyedLibrary assets={assets} />;
}
