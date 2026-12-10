import { useEffect, useMemo, useRef, useState } from "react";
import {
  describeExportRisk, describeSvgRisk, estimateSvgBytes, EXPORT_WIDTH_PRESETS, exportSize, MAX_EXPORT_WIDTH,
  MIN_EXPORT_WIDTH, parseExportWidth, type ExportRisk,
} from "@gcc/core";
import { computeFrame, type FrameInput, type FrameResult } from "../evaluate";
import { ExportError } from "../export/errors";
import { frameForExport } from "../export/frameForExport";
import { renderPng } from "../export/png";
import { scheduler } from "../export/scheduler";
import { loadExportSettings, saveExportSettings } from "../export/settings";
import { buildSvg } from "../export/svg";
import { downloadBlob, safeFileName } from "../files";
import { browserStorage, type StorageLike } from "../storage/presetStore";

const btn = "rounded border border-neutral-600 px-2 py-1 hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50";
const box = "min-w-0 rounded border border-neutral-700 bg-neutral-900 px-2 py-1";
const CUSTOM = "custom";

type Message = { tone: "info" | "error"; text: string };

interface Props {
  /** The editor state that decides the image (see `useFrameInput`). */
  input: FrameInput;
  /** The result shown on screen, and whether it is stale (a debounced edit is waiting). */
  result: FrameResult;
  pending: boolean;
  /** The preset name typed in the Presets panel: the file name and the SVG title. */
  name: string;
  /** Where the settings are kept. Defaults to the browser's localStorage; null disables saving. */
  storage?: StorageLike | null;
}

function riskClass(risk: ExportRisk): string {
  return risk.level === "blocked" ? "text-red-400" : "text-amber-300";
}

export function ExportPanel({ input, result, pending, name, storage }: Props) {
  const [store] = useState(() => (storage === undefined ? browserStorage() : storage));
  const [initial] = useState(() => loadExportSettings(store));
  const startsOnPreset = EXPORT_WIDTH_PRESETS.includes(initial.width);
  const [choice, setChoice] = useState(startsOnPreset ? String(initial.width) : CUSTOM);
  const [customText, setCustomText] = useState(startsOnPreset ? "" : String(initial.width));
  const [transparent, setTransparent] = useState(initial.transparent);
  const [busy, setBusy] = useState<"png" | "svg" | null>(null);
  const busyRef = useRef(false); // synchronous guard: two clicks in one tick cannot start two exports
  const [message, setMessage] = useState<Message | null>(null);
  // null: the file name follows the preset name; a string: the user typed their own for the exports.
  const [fileOverride, setFileOverride] = useState<string | null>(null);
  const fileName = fileOverride ?? name;

  const parsed = choice === CUSTOM ? parseExportWidth(customText) : ({ ok: true, width: Number(choice) } as const);
  const width = parsed.ok ? parsed.width : null;

  // Save a setting only when it changed to a valid value (never on mount).
  const saved = useRef({ width: initial.width, transparent: initial.transparent });
  useEffect(() => {
    if (width === null) return;
    if (saved.current.width === width && saved.current.transparent === transparent) return;
    saved.current = { width, transparent };
    saveExportSettings(store, { width, transparent });
  }, [width, transparent, store]);

  // The size estimates describe what an export would make, never the spotlighted view on the canvas.
  const full = useMemo(() => (result.ok && result.frame.viewLayers !== undefined ? computeFrame(input) : result), [result, input]);
  const frame = full.ok ? full.frame : null;
  const pngRisk = frame && width !== null ? describeExportRisk(exportSize(frame.grid, width)) : null;
  const svgBytes = useMemo(() => (frame ? estimateSvgBytes(frame.scene) : null), [frame]);
  const svgRisk = frame && svgBytes !== null ? describeSvgRisk(frame.grid, svgBytes) : null;

  // An "Exported ..." message describes the scene and name it was made from; drop it when either changes.
  useEffect(() => {
    setMessage((m) => (m?.tone === "info" && m.text.startsWith("Exported ") ? null : m));
  }, [input, name, fileName]);

  const choose = (value: string) => {
    setMessage(null);
    if (value === CUSTOM && customText === "" && width !== null) setCustomText(String(width)); // start from the current width
    setChoice(value);
  };

  const run = async (kind: "png" | "svg") => {
    if (busyRef.current || width === null) return;
    busyRef.current = true;
    // Everything the export uses is captured now, so edits made while it runs do not change it.
    const snapshot = { input, result, pending, width, transparent, name: name.trim(), fileName: fileName.trim() };
    setBusy(kind);
    setMessage({ tone: "info", text: `Creating the ${kind.toUpperCase()}...` });
    try {
      await scheduler.nextPaint(); // let the busy state paint before the heavy synchronous work
      const current = frameForExport(snapshot.input, snapshot.result, snapshot.pending);
      if (!current.ok) throw new ExportError(`Cannot export: ${current.error}`);
      if (kind === "png") {
        const png = await renderPng(current.frame, { widthPx: snapshot.width, transparent: snapshot.transparent });
        const filename = safeFileName(snapshot.fileName, ".png", "image");
        downloadBlob(filename, png.blob);
        setMessage({ tone: "info", text: `Exported ${filename} (${png.width} x ${png.height} px).` });
      } else {
        const svg = buildSvg(current.frame, { widthPx: snapshot.width, transparent: snapshot.transparent, title: snapshot.name });
        const filename = safeFileName(snapshot.fileName, ".svg", "image");
        downloadBlob(filename, svg.blob);
        setMessage({ tone: "info", text: `Exported ${filename} (${svg.bytes.toLocaleString("en-US")} bytes).` });
      }
    } catch (err) {
      setMessage({ tone: "error", text: err instanceof ExportError ? err.message : `Export failed: ${err instanceof Error ? err.message : String(err)}` });
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  const disabledPng = busy !== null || width === null || pngRisk?.level === "blocked";
  const disabledSvg = busy !== null || width === null || svgRisk?.level === "blocked";

  return (
    <section aria-labelledby="export-heading" aria-busy={busy !== null} className="flex flex-col gap-2 text-sm">
      <h2 id="export-heading" className="font-semibold">Export image</h2>
      <div className="flex items-center gap-2">
        <label htmlFor="export-width">Image width</label>
        <select id="export-width" className={`${box} flex-1`} value={choice} onChange={(e) => choose(e.target.value)}>
          {EXPORT_WIDTH_PRESETS.map((w) => (
            <option key={w} value={String(w)}>{w === 3840 ? "3840 px (4K)" : `${w} px`}</option>
          ))}
          <option value={CUSTOM}>Custom...</option>
        </select>
      </div>
      {choice === CUSTOM && (
        <div className="flex items-center gap-2">
          <label htmlFor="export-custom">Custom width (px)</label>
          <input id="export-custom" type="text" inputMode="numeric" autoComplete="off" className={`${box} w-28`} value={customText}
            aria-invalid={!parsed.ok} aria-describedby={parsed.ok ? "export-width-note" : "export-width-error"}
            onChange={(e) => { setMessage(null); setCustomText(e.target.value); }} />
          <span className="text-neutral-400">{MIN_EXPORT_WIDTH} to {MAX_EXPORT_WIDTH}</span>
        </div>
      )}
      {!parsed.ok && <p id="export-width-error" role="alert" className="text-red-400">{parsed.error}</p>}
      <p id="export-width-note" className="text-neutral-400">The height follows the grid. An SVG scales to any size; the width sets its nominal size.</p>
      <div className="flex items-center gap-2">
        <label htmlFor="export-file-name">File name</label>
        <input id="export-file-name" type="text" autoComplete="off" placeholder="image" className={`${box} flex-1`}
          value={fileName} onChange={(e) => { setMessage(null); setFileOverride(e.target.value); }} />
      </div>
      <p id="export-file-note" className="text-neutral-400">
        Defaults to the preset name until you type here. The extension (.png or .svg) is added for you.
      </p>
      <div className="flex items-center gap-2">
        <input id="export-transparent" type="checkbox" checked={transparent}
          onChange={(e) => { setMessage(null); setTransparent(e.target.checked); }} />
        <label htmlFor="export-transparent">Transparent background</label>
      </div>
      <div className="flex gap-2">
        <button type="button" className={btn} disabled={disabledPng} onClick={() => void run("png")}>Export PNG</button>
        <button type="button" className={btn} disabled={disabledSvg} onClick={() => void run("svg")}>Export SVG</button>
      </div>
      <div aria-live="polite" className="flex min-h-5 flex-col gap-1 text-neutral-300">
        {frame ? (
          <>
            {pngRisk && <p>{`PNG: ${pngRisk.summary}`}</p>}
            {pngRisk?.message && <p className={riskClass(pngRisk)}>{pngRisk.message}</p>}
            {svgRisk && <p>{`SVG: ${svgRisk.summary}`}</p>}
            {svgRisk?.message && <p className={riskClass(svgRisk)}>{svgRisk.message}</p>}
          </>
        ) : (
          <p>Fix the errors in the scene to see the export sizes.</p>
        )}
        {message?.tone === "info" && <p>{message.text}</p>}
      </div>
      {message?.tone === "error" && <p role="alert" className="text-red-400">{message.text}</p>}
    </section>
  );
}
