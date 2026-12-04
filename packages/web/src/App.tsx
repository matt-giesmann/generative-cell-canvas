import { useEffect, useReducer, useState } from "react";
import { reducer, initialState } from "./state/editorState";
import type { Frame } from "./evaluate";
import { useFrameState } from "./useFrame";
import { CanvasView } from "./components/CanvasView";
import { StatusBar } from "./components/StatusBar";
import { GridPanel } from "./components/GridPanel";
import { BackgroundPanel } from "./components/BackgroundPanel";
import { LayerTabs } from "./components/LayerTabs";
import { LayerEditor } from "./components/LayerEditor";
import { SlidersPanel } from "./components/SlidersPanel";
import { ScenePanel } from "./components/ScenePanel";
import { SplitPane } from "./components/SplitPane";

export function App({ frameDelayMs = 0 }: { frameDelayMs?: number }) {
  const [state, dispatch] = useReducer(reducer, undefined, initialState);
  const { result, pending } = useFrameState(state, frameDelayMs);
  const [frame, setFrame] = useState<Frame | null>(null);
  useEffect(() => {
    if (result.ok) setFrame(result.frame);
  }, [result]);

  return (
    <SplitPane
      left={
        <main className="flex flex-col gap-2" aria-busy={pending}>
          <CanvasView frame={frame} />
          <StatusBar error={result.ok ? null : result.error} warnings={result.ok ? result.frame.warnings : []} pending={pending} />
        </main>
      }
      right={
        <aside className="flex flex-col gap-4">
          <GridPanel state={state} dispatch={dispatch} />
          <BackgroundPanel state={state} dispatch={dispatch} />
          <LayerTabs state={state} dispatch={dispatch} errorLayerIndex={result.ok ? undefined : result.layerIndex} />
          <LayerEditor state={state} dispatch={dispatch} error={result.ok ? null : result} />
          <SlidersPanel state={state} dispatch={dispatch} />
          <ScenePanel state={state} dispatch={dispatch} />
        </aside>
      }
    />
  );
}
