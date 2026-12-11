import { cellLayerRefusal } from "../evaluate";
import { useState, type Dispatch } from "react";
import { parsePreset, serializePreset, type Preset } from "@gcc/core";
import { downloadText, readFileText, safeFileName } from "../files";
import type { Action, EditorState } from "../state/editorState";
import { toPreset } from "../state/toPreset";

const btn = "rounded border border-neutral-600 px-2 py-1 hover:bg-neutral-800";
const MAX_FILE_BYTES = 1_000_000;

type Message = { tone: "info" | "error"; lines: string[] };

interface Props {
  state: EditorState;
  dispatch: Dispatch<Action>;
  /** The name typed in the Presets panel; used for the file name and the preset's name. */
  name: string;
  /** Called with the preset that was imported, so the panel can show its name. */
  onImported: (preset: Preset) => void;
}

export function ExportImport({ state, dispatch, name, onImported }: Props) {
  const [message, setMessage] = useState<Message | null>(null);
  const [pasted, setPasted] = useState("");
  const say = (tone: Message["tone"], ...lines: string[]) => setMessage({ tone, lines });

  const exportJson = () => {
    const trimmed = name.trim();
    const made = toPreset(state, trimmed === "" ? undefined : trimmed);
    if (!made.ok) return say("error", ...made.errors);
    const filename = safeFileName(trimmed);
    downloadText(filename, serializePreset(made.preset));
    say("info", `Exported ${filename}.`);
  };

  /** Parse and validate everything first; only a fully valid preset is applied. Returns whether it was. */
  const importText = (text: string, source: string): boolean => {
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch (err) {
      say("error", `${source} is not valid JSON: ${err instanceof Error ? err.message : String(err)}`);
      return false;
    }
    const parsed = parsePreset(data);
    if (!parsed.ok) {
      say("error", `${source} is not a valid preset:`, ...parsed.errors);
      return false;
    }
    const { preset } = parsed;
    const tooMuch = cellLayerRefusal(preset.grid.cols, preset.grid.rows, preset.layers.length);
    if (tooMuch) {
      say("error", `${source} cannot be opened here:`, tooMuch);
      return false;
    }
    dispatch({ type: "loadPreset", preset });
    onImported(preset);
    const lines = [`Imported "${preset.name ?? source}".`];
    say("info", ...lines);
    return true;
  };

  const importFile = async (file: File) => {
    if (file.size > MAX_FILE_BYTES) return say("error", `${file.name} is too large (the limit is 1 MB).`);
    let text: string;
    try {
      text = await readFileText(file);
    } catch {
      return say("error", `Could not read ${file.name}.`);
    }
    importText(text, file.name);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btn} onClick={exportJson}>Export JSON</button>
        <label htmlFor="import-file">Import file</label>
        <input id="import-file" type="file" accept=".json,application/json" className="min-w-0 flex-1 text-xs"
          onChange={(e) => {
            const input = e.currentTarget;
            const file = input.files?.[0];
            if (file) void importFile(file).finally(() => { input.value = ""; }); // so the same file can be chosen again
          }} />
      </div>
      <label htmlFor="import-text">Paste preset JSON</label>
      <textarea id="import-text" rows={4} spellCheck={false}
        className="rounded border border-neutral-700 bg-neutral-900 p-2 font-mono text-xs"
        value={pasted} onChange={(e) => setPasted(e.target.value)} />
      <div>
        <button type="button" className={btn} onClick={() => { if (importText(pasted, "Pasted text")) setPasted(""); }}>
          Import pasted JSON
        </button>
      </div>
      {message?.tone === "error" && (
        <ul role="alert" className="list-disc pl-5 text-red-400">
          {message.lines.map((line, i) => <li key={i}>{line}</li>)}
        </ul>
      )}
      <p aria-live="polite" className="min-h-5 text-neutral-300">
        {message?.tone === "info" ? message.lines.join(" ") : ""}
      </p>
    </div>
  );
}
