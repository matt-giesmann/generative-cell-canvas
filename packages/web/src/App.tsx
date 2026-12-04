import { useEffect, useReducer, useState } from "react";
import { reducer, initialState } from "./state/editorState";
import type { Frame } from "./evaluate";
import { useFrameInput, useFrameState } from "./useFrame";
import { useAutosave } from "./useAutosave";
import { createPresetStore, type PresetStore, type StorageLike } from "./storage/presetStore";
import { ExportPanel } from "./components/ExportPanel";
import { CanvasView } from "./components/CanvasView";
import { RenderBoundary } from "./components/RenderBoundary";
import { StatusBar } from "./components/StatusBar";
import { GridPanel } from "./components/GridPanel";
import { BackgroundPanel } from "./components/BackgroundPanel";
import { LayerTabs } from "./components/LayerTabs";
import { LayerEditor } from "./components/LayerEditor";
import { SlidersPanel } from "./components/SlidersPanel";
import { PresetsPanel } from "./components/PresetsPanel";
import { ScenePanel } from "./components/ScenePanel";
import { SplitPane } from "./components/SplitPane";

interface AppProps {
  /** Milliseconds to wait before recomputing a large grid after an edit. 0 (the default) computes at once. */
  frameDelayMs?: number;
  /** Where presets are saved. Defaults to the browser's localStorage. */
  store?: PresetStore;
  /** Where the export settings (width, transparency) are kept. Defaults to the browser's localStorage. */
  exportStorage?: StorageLike | null;
}

export function App({ frameDelayMs = 0, store: injected, exportStorage }: AppProps) {
  const [store] = useState(() => injected ?? createPresetStore());
  const [draft] = useState(() => store.loadDraft());
  const [name, setName] = useState(() => draft.preset?.name ?? "");
  const [state, dispatch] = useReducer(reducer, draft.preset ?? undefined, initialState);
  const autosaveNote = useAutosave(state, store);
  const { result, pending } = useFrameState(state, frameDelayMs);
  const input = useFrameInput(state);
  const [frame, setFrame] = useState<Frame | null>(null);
  useEffect(() => {
    if (result.ok) setFrame(result.frame);
  }, [result]);

  return (
    <SplitPane
      left={
        <main className="flex flex-col gap-2" aria-busy={pending}>
          <RenderBoundary resetKey={frame}><CanvasView frame={frame} /></RenderBoundary>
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
          <PresetsPanel state={state} dispatch={dispatch} store={store} name={name} onNameChange={setName} startupNotice={draft.notice} autosaveNote={autosaveNote} />
          <ExportPanel input={input} result={result} pending={pending} name={name} storage={exportStorage} />
          <ScenePanel key={state.loadCount} state={state} dispatch={dispatch} />
        </aside>
      }
    />
  );
}
