export function StatusBar({ error, warnings, pending = false }: { error: string | null; warnings: string[]; pending?: boolean }) {
  return (
    <>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      {warnings.length > 0 && <p role="status" className="text-sm text-amber-300">{warnings.join("; ")}</p>}
      {/* Always rendered, so a screen reader notices when text appears. No role: "status" is the warnings line. */}
      <p aria-live="polite" className="h-5 text-sm text-neutral-400">{pending ? "Updating..." : ""}</p>
    </>
  );
}
