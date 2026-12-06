"use client";

import { useSearchParams } from "next/navigation";
import type { Asset } from "@/lib/mock-data";
import { LibraryView } from "./library-view";

/** Re-mount when the top-bar search sends a new ?q= so the search box picks it up. */
export function KeyedLibrary({ assets }: { assets: Asset[] }) {
  const q = useSearchParams().get("q") ?? "";
  return <LibraryView key={q} assets={assets} />;
}
