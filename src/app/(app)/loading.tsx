/** Shown inside the shell while a page's data loads (keeps navigation instant). */
export default function Loading() {
  return (
    <div className="page-loading" role="status" aria-live="polite">
      <div className="skeleton" style={{ width: 180, height: 22 }} />
      <div className="skeleton" style={{ height: 96 }} />
      <div className="skeleton" style={{ height: 320 }} />
      <span className="sr-only">Loading…</span>
    </div>
  );
}
