import { useEffect, useRef, useState, type Dispatch } from "react";
import { SHIPPED_PRESETS, type Preset } from "@gcc/core";
import type { Action, EditorState } from "../state/editorState";
import { toPreset } from "../state/toPreset";
import { PRESETS_KEY, type PresetStore } from "../storage/presetStore";
import { ExportImport } from "./ExportImport";

const btn = "rounded border border-neutral-600 px-2 py-1 hover:bg-neutral-800";
const box = "min-w-0 rounded border border-neutral-700 bg-neutral-900 px-2 py-1";

type Message = { tone: "info" | "error"; lines: string[] };
/** index is set when undoing a delete (put back where it was); null when undoing a replace. */
type Undo = { restore: Preset; index: number | null };
type Focus = { kind: "load"; name: string } | { kind: "load-at"; index: number };

interface Props {
  state: EditorState;
  dispatch: Dispatch<Action>;
  store: PresetStore;
  /** The preset name typed in the panel; shared with the Export image panel for file names. */
  name: string;
  onNameChange: (name: string) => void;
  /** A one-time notice from startup (for example a draft that could not be restored). */
  startupNotice?: string | null;
  /** Why the working scene is not being autosaved (a plain note, not an alert). */
  autosaveNote?: string | null;
}

export function PresetsPanel({ state, dispatch, store, name, onNameChange: setName, startupNotice = null, autosaveNote = null }: Props) {
  const [listing, setListing] = useState(() => store.list());
  const [message, setMessage] = useState<Message | null>(startupNotice ? { tone: "info", lines: [startupNotice] } : null);
  const [undo, setUndo] = useState<Undo | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const focusNext = useRef<Focus | null>(null);

  // Another tab may change the saved presets.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === PRESETS_KEY) setListing(store.list());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [store]);

  // Keyboard users must not lose their place when the button they pressed disappears.
  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    focusNext.current = null;
    const loads = Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>("button[data-load]") ?? []);
    const button = target.kind === "load" ? loads.find((b) => b.dataset.load === target.name) : loads[Math.min(target.index, loads.length - 1)];
    (button ?? nameRef.current)?.focus();
  });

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
    setUndo(saved.replaced ? { restore: saved.replaced, index: null } : null);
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
    focusNext.current = { kind: "load-at", index: listing.presets.indexOf(preset) };
    if (!removed.removed) {
      setUndo(null);
      return say("info", `"${preset.name}" was already gone.`);
    }
    setUndo({ restore: removed.removed, index: removed.index });
    say("info", `Deleted "${preset.name}".`);
  };

  const undoLast = () => {
    if (!undo) return;
    const restored = undo.index === null ? store.save(undo.restore) : store.restore(undo.restore, undo.index);
    if (!restored.ok) {
      refresh();
      if ("conflict" in restored && restored.conflict) setUndo(null);
      return say("error", restored.error);
    }
    refresh();
    setUndo(null);
    focusNext.current = { kind: "load", name: undo.restore.name! };
    say("info", `Restored "${undo.restore.name}".`);
  };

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
        <input id="preset-name" ref={nameRef} type="text" maxLength={80} className={`${box} flex-1`} value={name}
          onChange={(e) => setName(e.target.value)} />
        <button type="button" className={btn} onClick={save}>Save</button>
      </div>

      <ul aria-label="Saved presets" ref={listRef} className="flex flex-col gap-1">
        {listing.presets.map((p, i) => (
          <li key={`${i}-${p.name}`} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate">{p.name}</span>
            <button type="button" className={btn} aria-label={`Load ${p.name}`} data-load={p.name} onClick={() => load(p)}>Load</button>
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
          {(message?.tone === "info" ? message.lines : []).join(" ")}
        </p>
        {undo && <button type="button" className={btn} onClick={undoLast}>Undo</button>}
      </div>
      {listing.notices.map((n) => <p key={n} className="text-neutral-400">{n}</p>)}
      {autosaveNote && <p className="text-amber-300">{autosaveNote}</p>}

      <ExportImport state={state} dispatch={dispatch} name={name}
        onImported={(preset) => { setName(preset.name ?? ""); setUndo(null); }} />
    </section>
  );
}
