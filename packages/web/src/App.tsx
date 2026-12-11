import { useEffect, useReducer, useRef, useState } from "react";
import { parseLink, type ParsedLink } from "@gcc/bridge";
import { reducer, initialState, spotlightIndexes } from "./state/editorState";
import type { GoodCanvasResult } from "./canvasJob";
import { useFrameInput, useFrameState } from "./useFrame";
import { useAutosave } from "./useAutosave";
import { browserStorage, createPresetStore, type PresetStore, type StorageLike } from "./storage/presetStore";
import { ExportPanel } from "./components/ExportPanel";
import { ExportImport } from "./components/ExportImport";
import { RenderBar } from "./components/RenderBar";
import { loadPreviewMode, savePreviewMode, type PreviewMode } from "./previewMode";
import { usePreviewWidth } from "./usePreviewWidth";
import { OptionsTabs } from "./components/OptionsTabs";
import { CanvasView } from "./components/CanvasView";
import { RenderBoundary } from "./components/RenderBoundary";
import { inputSizeWarning } from "./evaluate";
import { StatusBar } from "./components/StatusBar";
import { GridPanel } from "./components/GridPanel";
import { BackgroundPanel } from "./components/BackgroundPanel";
import { LayerRow } from "./components/LayerRow";
import { LayerEditor } from "./components/LayerEditor";
import { SlidersPanel } from "./components/SlidersPanel";
import { EquationsPanel } from "./components/EquationsPanel";
import { PolygonsPanel } from "./components/PolygonsPanel";
import { GuidesPanel } from "./components/GuidesPanel";
import { PresetsPanel } from "./components/PresetsPanel";
import { ScenePanel } from "./components/ScenePanel";
import { SplitPane } from "./components/SplitPane";
import { LogPanel } from "./components/LogPanel";
import { useChangeLog } from "./useChangeLog";
import { AgentPanel } from "./components/AgentPanel";
import { AgentBadge } from "./components/AgentBadge";
import { AGENT_ENABLED } from "./agentFlag";
import { useAgentBridge } from "./bridge/useAgentBridge";
import type { SocketLike } from "./bridge/client";

interface AppProps {
  /** Milliseconds to wait before recomputing a large grid after an edit. 0 (the default) computes at once. */
  frameDelayMs?: number;
  /** Where presets are saved. Defaults to the browser's localStorage. */
  store?: PresetStore;
  /** Where the export settings (width, transparency) are kept. Defaults to the browser's localStorage. */
  exportStorage?: StorageLike | null;
  /** Opens the agent connection. Defaults to the browser WebSocket; tests inject a fake. */
  bridgeSocket?: (url: string) => SocketLike;
  /** Whether the agent options (link panel, badge, hash link) are available. Defaults to the VITE_ENABLE_AGENT build flag. */
  agentEnabled?: boolean;
  /** Milliseconds without a further edit before your changes are logged as one entry. Defaults to 1000. */
  logSettleMs?: number;
}

const BRIDGE_HASH = "#bridge=";

/** The agent link in the address bar, if there is one (a bad one comes back as an error the panel shows). */
function readHashLink(): ParsedLink | null {
  return window.location.hash.startsWith(BRIDGE_HASH) ? parseLink(window.location.hash) : null;
}

export function App({ frameDelayMs = 0, store: injected, exportStorage, bridgeSocket, agentEnabled = AGENT_ENABLED, logSettleMs = 1000 }: AppProps) {
  const [store] = useState(() => injected ?? createPresetStore());
  const [draft] = useState(() => store.loadDraft());
  const [name, setName] = useState(() => draft.preset?.name ?? "");
  const [state, dispatch] = useReducer(reducer, draft.preset ?? undefined, initialState);
  const autosaveNote = useAutosave(state, store);
  // The export settings and the preview mode share one store.
  const [settingsStore] = useState(() => (exportStorage === undefined ? browserStorage() : exportStorage));
  const [preview, setPreview] = useState<PreviewMode>(() => loadPreviewMode(settingsStore));
  const choosePreview = (mode: PreviewMode) => {
    setPreview(mode);
    savePreviewMode(settingsStore, mode);
  };
  const paneRef = useRef<HTMLElement>(null);
  const previewWidth = usePreviewWidth(paneRef, preview === "sharp");
  const { result, pending } = useFrameState(state, frameDelayMs, undefined, previewWidth);
  const input = useFrameInput(state);
  const [frame, setFrame] = useState<GoodCanvasResult | null>(null);
  useEffect(() => {
    if (result.ok) setFrame(result);
  }, [result]);

  // From the committed input plus the last measured picture, so it needs no extra evaluation or re-render.
  const sizeNote = inputSizeWarning(input, frame?.msPerCellLayer);

  const changeLog = useChangeLog(state, result, { settleMs: logSettleMs });

  const [tab, setTab] = useState("gen");
  const bridge = useAgentBridge({ state, dispatch, pending, name, createSocket: bridgeSocket });
  // A link in the address bar is only remembered, never used: the user presses Connect.
  // `n` changes when a new link arrives, which remounts the panel with that link (a bad link comes back as an error it shows).
  const [arrived, setArrived] = useState(() => ({ n: 0, link: agentEnabled ? readHashLink() : null }));
  // An arriving agent link switches to Setup, where the Agent panel is.
  useEffect(() => {
    if (agentEnabled && arrived.link) setTab("setup");
  }, [agentEnabled, arrived]);
  useEffect(() => {
    if (!agentEnabled) return;
    // The token must not stay in the address bar or the history entry. Idempotent, so StrictMode's second run is harmless.
    const strip = () => window.history.replaceState(null, "", window.location.pathname + window.location.search);
    if (window.location.hash.startsWith(BRIDGE_HASH)) strip();
    // A link pasted into the address bar of a page that is already open changes only the hash: no reload, so handle it here too.
    const onHashChange = () => {
      const link = readHashLink();
      if (!link) return;
      strip();
      setArrived((a) => ({ n: a.n + 1, link }));
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [agentEnabled]);

  const lit = spotlightIndexes(state);
  const spotlight = lit && {
    labels: lit.map((i) => state.layers[i].name?.trim() || `layer ${i + 1}`),
    onClear: () => dispatch({ type: "clearSpotlight" }),
  };

  return (
    <SplitPane
      left={
        <main ref={paneRef} className="flex flex-col gap-2" aria-busy={pending}>
          <RenderBar preview={preview} onPreviewChange={choosePreview} badge={agentEnabled ? <AgentBadge bridge={bridge} /> : undefined} spotlight={spotlight} />
          <RenderBoundary resetKey={frame}><CanvasView frame={frame} mode={preview} /></RenderBoundary>
          <StatusBar error={result.ok ? null : result.error} warnings={[...(result.ok ? result.warnings : []), ...(sizeNote ? [sizeNote] : [])]} pending={pending} />
        </main>
      }
      right={
        <aside className="flex flex-col">
          <OptionsTabs
            selected={tab}
            onSelect={setTab}
            tabs={[
              {
                id: "setup",
                label: "Setup",
                content: (
                  <>
                    {agentEnabled && <AgentPanel key={`link-${arrived.n}`} bridge={bridge} initialLink={arrived.link} />}
                    <PresetsPanel state={state} dispatch={dispatch} store={store} name={name} onNameChange={setName} startupNotice={draft.notice} autosaveNote={autosaveNote} />
                    <GridPanel state={state} dispatch={dispatch} sizeNote={sizeNote} />
                    <BackgroundPanel state={state} dispatch={dispatch} />
                    <ScenePanel key={`scene-${state.loadCount}`} state={state} dispatch={dispatch} />
                  </>
                ),
              },
              {
                id: "gen",
                label: "Gen config",
                content: (
                  <>
                    <LayerRow state={state} dispatch={dispatch} errorLayerIndex={result.ok ? undefined : result.layerIndex} />
                    <LayerEditor state={state} dispatch={dispatch} error={result.ok ? null : result} />
                    <SlidersPanel state={state} dispatch={dispatch} />
                    <EquationsPanel state={state} dispatch={dispatch} error={result.ok ? null : result} />
                    <PolygonsPanel state={state} dispatch={dispatch} />
                    <GuidesPanel state={state} dispatch={dispatch} />
                  </>
                ),
              },
              {
                id: "export",
                label: "Export",
                content: (
                  <>
                    <ExportPanel input={input} result={result} name={name} storage={settingsStore} />
                    <ExportImport state={state} dispatch={dispatch} name={name} onImported={(preset) => setName(preset.name ?? "")} />
                  </>
                ),
              },
              {
                id: "log",
                label: "Log",
                content: <LogPanel entries={changeLog.entries} onClear={changeLog.clear} />,
              },
            ]}
          />
        </aside>
      }
    />
  );
}
