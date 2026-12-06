import { Suspense } from "react";
import { SubmitForm } from "./submit-form";

export default function SubmitPage() {
  return (
    <Suspense fallback={<p className="muted">Loading…</p>}>
      <SubmitForm />
    </Suspense>
  );
}
