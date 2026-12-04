import { useState, type Dispatch } from "react";
import { SHIPPED_PRESETS, type Preset } from "@gcc/core";
import type { Action, EditorState } from "../state/editorState";
import { toPreset } from "../state/toPreset";
import type { PresetStore } from "../storage/presetStore";

const btn = "rounded border border-neutral-600 px-2 py-1 hover:bg-neutral-800";
const box = "min-w-0 rounded border border-neutral-700 bg-neutral-900 px-2 py-1";

type Message = { tone: "info" | "error"; lines: string[] };
type Undo = { restore: Preset };

interface Props {
  state: EditorState;
  dispatch: Dispatch<Action>;
  store: PresetStore;
  /** A one-time notice from startup (for example a draft that could not be restored). */
  startupNotice?: string | null;
}

export function PresetsPanel({ state, dispatch, store, startupNotice = null }: Props) {
  const [listing, setListing] = useState(() => store.list());
  const [name, setName] = useState("");
  const [message, setMessage] = useState<Message | null>(startupNotice ? { tone: "info", lines: [startupNotice] } : null);
  const [undo, setUndo] = useState<Undo | null>(null);

  const say = (tone: Message["tone"], ...lines: string[]) => setMessage({ tone, lines });
  const refresh = () => setListing(store.list());

  const save = () => {
    const trimmed = name.trim();
    if (trimmed === "") return say("error", "Enter a name for the preset first.");
    const made = toPreset(state, trimmed);
    if (!made.ok) return say("error", ...made.errors);
    const saved = store.save(made.preset);
    if (!saved.ok) return say("error", saved.error);
    refresh();
    setUndo(saved.replaced ? { restore: saved.replaced } : null);
    say("info", saved.replaced ? `Replaced the saved preset "${trimmed}".` : `Saved "${trimmed}".`);
  };

  const load = (preset: Preset) => {
    dispatch({ type: "loadPreset", preset });
    setName(preset.name ?? "");
    setUndo(null);
    say("info", `Loaded "${preset.name ?? "preset"}".`);
  };

  const remove = (preset: Preset) => {
    const removed = store.remove(preset.name!);
    if (!removed.ok) return say("error", removed.error);
    refresh();
    setUndo(removed.removed ? { restore: removed.removed } : null);
    say("info", `Deleted "${preset.name}".`);
  };

  const undoLast = () => {
    if (!undo) return;
    const restored = store.save(undo.restore);
    if (!restored.ok) return say("error", restored.error);
    refresh();
    setUndo(null);
    say("info", `Restored "${undo.restore.name}".`);
  };

  const notices = [...listing.notices];

  return (
    <section aria-labelledby="presets-heading" className="flex flex-col gap-2 text-sm">
      <h2 id="presets-heading" className="font-semibold">Presets</h2>
      <div className="flex items-center gap-2">
        <label htmlFor="preset">Preset</label>
        <select id="preset" className={`${box} flex-1`} value=""
          onChange={(e) => {
            const preset = SHIPPED_PRESETS.find((p) => p.name === e.target.value);
            if (preset) load(preset);
          }}>
          <option value="">(load a preset)</option>
          {SHIPPED_PRESETS.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
        </select>
      </div>

      <div className="flex items-center gap-2">
        <label htmlFor="preset-name">Preset name</label>
        <input id="preset-name" type="text" maxLength={80} className={`${box} flex-1`} value={name}
          onChange={(e) => setName(e.target.value)} />
        <button type="button" className={btn} onClick={save}>Save</button>
      </div>

      <ul aria-label="Saved presets" className="flex flex-col gap-1">
        {listing.presets.map((p) => (
          <li key={p.name} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate">{p.name}</span>
            <button type="button" className={btn} aria-label={`Load ${p.name}`} onClick={() => load(p)}>Load</button>
            <button type="button" className={btn} aria-label={`Delete ${p.name}`} onClick={() => remove(p)}>Delete</button>
          </li>
        ))}
      </ul>
      {listing.presets.length === 0 && <p className="text-neutral-400">No saved presets yet.</p>}

      {message?.tone === "error" && (
        <ul role="alert" className="list-disc pl-5 text-red-400">
          {message.lines.map((line, i) => <li key={i}>{line}</li>)}
        </ul>
      )}
      <div className="flex items-center gap-2">
        <p aria-live="polite" className="min-h-5 flex-1 text-neutral-300">
          {[...(message?.tone === "info" ? message.lines : []), ...notices].join(" ")}
        </p>
        {undo && <button type="button" className={btn} onClick={undoLast}>Undo</button>}
      </div>
    </section>
  );
}
