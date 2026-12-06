"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { LibraryView } from "./library-view";

/** Re-mount when the top-bar search sends a new ?q= so the search box picks it up. */
function Keyed() {
  const q = useSearchParams().get("q") ?? "";
  return <LibraryView key={q} />;
}

export default function LibraryPage() {
  return (
    <Suspense fallback={<p className="muted">Loading…</p>}>
      <Keyed />
    </Suspense>
  );
}
