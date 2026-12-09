import type { ChangeSource } from "../state/editorState";
import type { Change } from "../state/diffContent";
import type { LogEntry } from "../useChangeLog";

const SOURCE_LABEL: Record<ChangeSource, string> = { user: "You", agent: "Agent", load: "Preset or import", undo: "Undo" };
const SUMMARY_MAX = 60;

const two = (n: number) => String(n).padStart(2, "0");
const clock = (ms: number) => {
  const d = new Date(ms);
  return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
};
const truncate = (text: string) => (text.length > SUMMARY_MAX ? `${text.slice(0, SUMMARY_MAX)}…` : text);

/** Note-style changes (and a slider rename, whose label has the arrow) have nothing to show after the label. */
function line(c: Change, clip = (t: string) => t): string {
  return c.before === "" && c.after === "" || c.label.includes("→") ? c.label : `${c.label}: ${clip(c.before)} → ${clip(c.after)}`;
}

export function LogPanel({ entries, onClear }: { entries: LogEntry[]; onClear: () => void }) {
  const newestFirst = [...entries].reverse();
  return (
    <section aria-label="Change log" className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Change log</h2>
        <button
          type="button"
          disabled={entries.length === 0}
          onClick={onClear}
          className="rounded border border-neutral-700 px-2 py-1 text-sm hover:bg-neutral-800 disabled:opacity-50"
        >
          Clear
        </button>
      </div>
      {entries.length === 0 ? (
        <p className="text-sm text-neutral-400">Changes appear here as you edit.</p>
      ) : (
        <ul aria-label="Log entries" className="flex flex-col gap-1">
          {newestFirst.map((e) => (
            <li key={e.id} className="rounded border border-neutral-800 p-2 text-sm">
              <div className="flex items-center gap-2">
                <time className="font-mono text-neutral-400">{clock(e.at)}</time>
                <span className="rounded bg-neutral-800 px-1.5 text-xs">{SOURCE_LABEL[e.source]}</span>
              </div>
              <details>
                <summary className="cursor-pointer break-words">
                  {truncate(line(e.changes[0], truncate))}
                  {e.changes.length > 1 && ` and ${e.changes.length - 1} more`}
                </summary>
                <ul className="mt-1 flex flex-col gap-0.5 break-words pl-4">
                  {e.changes.map((c, i) => <li key={i}>{line(c)}</li>)}
                </ul>
              </details>
              {e.error !== undefined && <p className="mt-1 text-red-400">{e.error}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
