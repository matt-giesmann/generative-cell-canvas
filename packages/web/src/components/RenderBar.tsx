import type { ReactNode } from "react";
import type { PreviewMode as Mode } from "../previewMode";
import { PreviewMode } from "./PreviewMode";

/** The compact bar above the rendered image: the preview setting and, when an agent is connected, its badge. */
export function RenderBar({
  preview,
  onPreviewChange,
  badge,
  spotlight,
}: {
  preview: Mode;
  onPreviewChange: (mode: Mode) => void;
  /** The connected-agent display; leave out when the agent is disabled. */
  badge?: ReactNode;
  /** The layers currently spotlit (view only); leave out when there is no spotlight. */
  spotlight?: { labels: string[]; onClear: () => void };
}) {
  return (
    <>
      <div data-testid="render-bar" className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <PreviewMode value={preview} onChange={onPreviewChange} />
        {badge}
      </div>
      {spotlight && (
        <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded border border-amber-400/50 bg-amber-950/40 px-2 py-1 text-sm text-amber-200">
          <span>{`Spotlight: ${spotlight.labels.join(", ")}`}</span>
          <button type="button" className="rounded border border-amber-400/60 px-2 py-0.5 text-xs hover:bg-amber-900/50" onClick={spotlight.onClear}>
            Clear spotlight
          </button>
        </div>
      )}
    </>
  );
}
