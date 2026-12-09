import type { ReactNode } from "react";
import type { PreviewMode as Mode } from "../previewMode";
import { PreviewMode } from "./PreviewMode";

/** The always-visible strip above the option tabs: the preview setting and, when the agent is enabled, the agent link. */
export function TopStrip({
  preview,
  onPreviewChange,
  agent,
  agentOpen,
  onAgentOpenChange,
}: {
  preview: Mode;
  onPreviewChange: (mode: Mode) => void;
  /** The Agent link panel; leave out when the agent is disabled. */
  agent?: ReactNode;
  agentOpen?: boolean;
  onAgentOpenChange?: (open: boolean) => void;
}) {
  return (
    <div data-testid="top-strip" className="flex flex-col gap-2">
      <PreviewMode value={preview} onChange={onPreviewChange} />
      {agent && (
        <details open={agentOpen} onToggle={(e) => onAgentOpenChange?.(e.currentTarget.open)} className="text-sm">
          <summary className="cursor-pointer select-none">Agent</summary>
          <div className="mt-2 max-h-64 overflow-auto">{agent}</div>
        </details>
      )}
    </div>
  );
}
