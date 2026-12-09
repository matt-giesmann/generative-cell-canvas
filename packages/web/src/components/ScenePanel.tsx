import { useState, type Dispatch } from "react";
import { parseSceneJson, toSceneSpec, type Action, type EditorState } from "../state/editorState";

const btn = "rounded border border-neutral-600 px-2 py-1 hover:bg-neutral-800";

/**
 * `App` keys this panel by `state.loadCount`, so loading a scene or preset resets the draft (an agent change does not
 * bump it: the draft stays and the notice below says the scene changed). Edits to the
 * layers, formulas or background made while a draft exists are detected by comparing against the scene
 * text the draft started from.
 */
export function ScenePanel({ state, dispatch }: { state: EditorState; dispatch: Dispatch<Action> }) {
  const [draft, setDraft] = useState<{ text: string; base: string } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const current = JSON.stringify(toSceneSpec(state), null, 2);
  const text = draft?.text ?? current;
  const stale = draft !== null && draft.base !== current;

  return (
    <section className="flex flex-col gap-2 text-sm">
      <h2 className="font-semibold">Scene</h2>
      <textarea aria-label="Scene JSON" spellCheck={false} rows={12}
        className="rounded border border-neutral-700 bg-neutral-900 p-2 font-mono text-xs"
        value={text} onChange={(e) => setDraft({ text: e.target.value, base: draft?.base ?? current })} />
      {message && <p role="alert" className="text-red-400">{message}</p>}
      {stale && (
        <p aria-live="polite" className="text-amber-300">
          The scene has changed since you started editing this JSON. Apply JSON will replace those changes; Revert JSON shows the current scene.
        </p>
      )}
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
      <p className="text-neutral-400">Scene JSON covers the background, layers and equations; grid and sliders are set above.</p>
    </section>
  );
}
