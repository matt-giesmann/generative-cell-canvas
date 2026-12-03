export function StatusBar({ error, warnings }: { error: string | null; warnings: string[] }) {
  return (
    <>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      {warnings.length > 0 && <p role="status" className="text-sm text-amber-300">{warnings.join("; ")}</p>}
    </>
  );
}
