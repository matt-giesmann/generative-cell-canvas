import { useEffect, useReducer, useState } from "react";
import { reducer, initialState } from "./state/editorState";
import type { Frame } from "./evaluate";
import { useFrame } from "./useFrame";
import { CanvasView } from "./components/CanvasView";
import { StatusBar } from "./components/StatusBar";
import { GridPanel } from "./components/GridPanel";
import { BackgroundPanel } from "./components/BackgroundPanel";
import { LayerTabs } from "./components/LayerTabs";
import { LayerEditor } from "./components/LayerEditor";
import { SlidersPanel } from "./components/SlidersPanel";
import { ScenePanel } from "./components/ScenePanel";

export function App() {
  const [state, dispatch] = useReducer(reducer, undefined, initialState);
  const result = useFrame(state);
  const [frame, setFrame] = useState<Frame | null>(null);
  useEffect(() => {
    if (result.ok) setFrame(result.frame);
  }, [result]);

  return (
    <div className="flex min-h-screen items-start gap-4 p-4">
      <main className="flex min-w-0 flex-1 flex-col gap-2">
        <CanvasView frame={frame} />
        <StatusBar error={result.ok ? null : result.error} warnings={result.ok ? result.frame.warnings : []} />
      </main>
      <aside className="flex w-[28rem] max-w-full flex-col gap-4">
        <GridPanel state={state} dispatch={dispatch} />
        <BackgroundPanel state={state} dispatch={dispatch} />
        <LayerTabs state={state} dispatch={dispatch} errorLayerIndex={result.ok ? undefined : result.layerIndex} />
        <LayerEditor state={state} dispatch={dispatch} error={result.ok ? null : result} />
        <SlidersPanel state={state} dispatch={dispatch} />
        <ScenePanel state={state} dispatch={dispatch} />
      </aside>
    </div>
  );
}
