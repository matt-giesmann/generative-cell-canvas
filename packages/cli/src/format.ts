/** Left-aligned columns, two spaces apart; the last column is not padded. Ends with a newline. */
export function formatTable(header: string[], rows: string[][]): string {
  const all = [header, ...rows];
  const widths = header.map((_, col) => Math.max(...all.map((row) => (row[col] ?? "").length)));
  return (
    all
      .map((row) =>
        row
          .map((cell, col) => (col === row.length - 1 ? cell : cell.padEnd(widths[col])))
          .join("  ")
          .trimEnd()
      )
      .join("\n") + "\n"
  );
}

/** A byte count for people, decimal units like core's. */
export function formatSize(bytes: number): string {
  if (bytes < 1e3) return `${bytes} B`;
  if (bytes < 1e6) return `${(bytes / 1e3).toFixed(1)} KB`;
  return `${(bytes / 1e6).toFixed(1)} MB`;
}

/** One line for one problem, a counted list for several. Callers add `error: ` or `FAIL ` to the first line. */
export function describeProblems(label: string, errors: readonly string[]): string[] {
  if (errors.length === 1) return [`${label}: ${errors[0]}`];
  return [`${label}: ${errors.length} problems:`, ...errors.map((e) => `  ${e}`)];
}
