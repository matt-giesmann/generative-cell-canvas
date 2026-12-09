import type { ReactNode } from "react";
import type { PreviewMode as Mode } from "../previewMode";
import { PreviewMode } from "./PreviewMode";

/** The compact bar above the rendered image: the preview setting and, when an agent is connected, its badge. */
export function RenderBar({
  preview,
  onPreviewChange,
  badge,
}: {
  preview: Mode;
  onPreviewChange: (mode: Mode) => void;
  /** The connected-agent display; leave out when the agent is disabled. */
  badge?: ReactNode;
}) {
  return (
    <div data-testid="render-bar" className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <PreviewMode value={preview} onChange={onPreviewChange} />
      {badge}
    </div>
  );
}
