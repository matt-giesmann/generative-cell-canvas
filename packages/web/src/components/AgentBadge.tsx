import type { AgentBridge } from "../bridge/useAgentBridge";

const btn = "rounded border border-neutral-600 px-2 py-1 text-sm hover:bg-neutral-800";

/** Shown in the render bar above the picture while an agent is connected: who is in control, and the way out. */
export function AgentBadge({ bridge }: { bridge: AgentBridge }) {
  if (bridge.status.phase !== "connected") return null;
  const { paused, canUndo, lastActivity } = bridge;
  return (
    <section aria-label="Agent connection" className="flex flex-col gap-1 rounded border border-sky-700 bg-neutral-900 px-2 py-1">
      <div className="flex flex-wrap items-center gap-2">
        <span aria-hidden="true" className={`inline-block h-2 w-2 rounded-full ${paused ? "bg-amber-400" : "bg-emerald-400"}`} />
        <span aria-live="polite" className="text-sm">{paused ? "Agent connected (paused)" : "Agent connected"}</span>
        <button type="button" className={btn} onClick={() => bridge.setPaused(!paused)}>{paused ? "Resume" : "Pause"}</button>
        <button type="button" className={btn} onClick={bridge.disconnect}>Disconnect</button>
        {canUndo && <button type="button" className={btn} onClick={bridge.undo}>Undo agent changes</button>}
      </div>
      {lastActivity && <p className="text-xs text-neutral-400">Last change: {lastActivity.summary}</p>}
    </section>
  );
}
