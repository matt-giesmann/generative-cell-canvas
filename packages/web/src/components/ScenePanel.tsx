import { useState, type Dispatch } from "react";
import { parseSceneJson, toSceneSpec, type Action, type EditorState } from "../state/editorState";
import { SHIPPED_PRESETS } from "@gcc/core";

const btn = "rounded border border-neutral-600 px-2 py-1 hover:bg-neutral-800";

export function ScenePanel({ state, dispatch }: { state: EditorState; dispatch: Dispatch<Action> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const text = draft ?? JSON.stringify(toSceneSpec(state), null, 2);

  return (
    <section className="flex flex-col gap-2 text-sm">
      <h2 className="font-semibold">Scene</h2>
      <div className="flex items-center gap-2">
        <label htmlFor="preset">Preset</label>
        <select id="preset" className="min-w-0 flex-1 rounded border border-neutral-700 bg-neutral-900 px-2 py-1" value=""
          onChange={(e) => {
            const preset = SHIPPED_PRESETS.find((p) => p.name === e.target.value);
            if (preset) {
              dispatch({ type: "loadPreset", preset });
              setDraft(null);
              setMessage(null);
            }
          }}>
          <option value="">(load a preset)</option>
          {SHIPPED_PRESETS.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
        </select>
      </div>
      <textarea aria-label="Scene JSON" spellCheck={false} rows={12}
        className="rounded border border-neutral-700 bg-neutral-900 p-2 font-mono text-xs"
        value={text} onChange={(e) => setDraft(e.target.value)} />
      {message && <p role="alert" className="text-red-400">{message}</p>}
      <div className="flex gap-2">
        <button type="button" className={btn} onClick={() => {
          const result = parseSceneJson(text);
          if (!result.ok) { setMessage(result.error); return; }
          dispatch({ type: "loadScene", scene: result.scene });
          setDraft(null);
          setMessage(null);
        }}>Apply JSON</button>
        <button type="button" className={btn} onClick={() => { setDraft(null); setMessage(null); }}>Revert JSON</button>
      </div>
      <p className="text-neutral-400">Scene JSON covers the background and layers; grid and sliders are set above.</p>
    </section>
  );
}
