import { useEffect, useRef, useState } from "react";
import {
  createSquareGrid, createHexGrid, evaluateScene, renderScene, listProperties, listShapes,
  FormulaError, PipelineError, FUNCTION_ARITY, type SceneSpec, type Grid,
} from "@gcc/core";

const SIZE = 600;
const MIN_DIM = 1;
const MAX_DIM = 100;
const MAX_CANVAS_HEIGHT = 4000;

type GridKindChoice = "square" | "hex-flat" | "hex-pointy";

const DEFAULT_SCENE = JSON.stringify(
  {
    background: { hue: 220, saturation: 0.3, lightness: 0.08 },
    layers: [
      {
        shape: "polygon",
        formulas: {
          sides: "6",
          size: "0.5 + 0.4 * noise(u * 4, v * 4)",
          strokeWidth: "0.04 + 0.12 * v",
          strokeHue: "u * 300",
          strokeSat: "0.8",
          strokeLight: "0.55",
          fillHue: "u * 300 + 150",
          fillSat: "0.6",
          fillLight: "0.25 + 0.3 * noise(u * 6, v * 6)",
        },
      },
      {
        shape: "polygon",
        formulas: {
          size: "0.2 + 0.15 * sin(x * 0.7)",
          rotation: "pi / 6",
          fillAlpha: "0",
          strokeWidth: "0.03 + 0.04 * u",
          strokeHue: "(1 - u) * 300",
        },
      },
    ],
  },
  null,
  2
);

const honeycomb = (rotation: string) =>
  JSON.stringify(
    {
      background: { hue: 230, saturation: 0.25, lightness: 0.07 },
      layers: [
        {
          shape: "polygon",
          formulas: {
            sides: "6",
            size: "0.94",
            rotation,
            fillHue: "q * 30 + s * 12",
            fillSat: "0.6",
            fillLight: "0.3 + 0.2 * noise(u * 5, v * 5)",
            strokeWidth: "0.06",
            strokeHue: "q * 30 + s * 12 + 180",
            strokeLight: "0.65",
          },
        },
        {
          shape: "circle",
          formulas: {
            size: "0.25 + 0.2 * sin(x * 0.8 + y * 0.5)",
            fillHue: "q * 30 + s * 12 + 180",
            fillLight: "0.6",
          },
        },
      ],
    },
    null,
    2
  );

const EXAMPLES: { label: string; grid: { kind: GridKindChoice; cols: number; rows: number }; scene: string }[] = [
  { label: "Hexagon rings (square grid)", grid: { kind: "square", cols: 20, rows: 20 }, scene: DEFAULT_SCENE },
  { label: "Honeycomb (flat-top hex grid)", grid: { kind: "hex-flat", cols: 16, rows: 14 }, scene: honeycomb("0") },
  { label: "Honeycomb (pointy-top hex grid)", grid: { kind: "hex-pointy", cols: 16, rows: 14 }, scene: honeycomb("pi / 6") },
];

/** Parses a dimension input. Returns null for empty or non-numeric text, otherwise the value clamped to 1..100. */
function parseDim(raw: string): { value: number; clamped: boolean; rounded: boolean } | null {
  if (raw.trim() === "") return null;
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return null;
  const value = Math.min(MAX_DIM, Math.max(MIN_DIM, n));
  return { value, clamped: value !== n, rounded: n !== Number(raw) };
}

function describeError(err: unknown): string {
  if (err instanceof FormulaError) {
    const where = err.start === err.end ? `at char ${err.start}` : `chars ${err.start}-${err.end}`;
    const place = [err.layerIndex !== undefined ? `layer ${err.layerIndex + 1}` : null, err.property ?? null]
      .filter(Boolean)
      .join(", ");
    return `${place ? `${place}: ` : ""}${err.message} (${where})`;
  }
  if (err instanceof PipelineError) {
    return err.layerIndex !== undefined && !err.message.startsWith("Layer ")
      ? `layer ${err.layerIndex + 1}: ${err.message}`
      : err.message;
  }
  return err instanceof Error ? err.message : String(err);
}

export function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [text, setText] = useState(DEFAULT_SCENE);
  const [gridKind, setGridKind] = useState<GridKindChoice>("square");
  const [colsText, setColsText] = useState("20");
  const [rowsText, setRowsText] = useState("20");
  const [example, setExample] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const cols = parseDim(colsText);
    const rows = parseDim(rowsText);
    if (!cols || !rows) {
      setWarning(null);
      setError(`${!cols ? "Columns" : "Rows"} must be a number from ${MIN_DIM} to ${MAX_DIM}`);
      return;
    }
    let spec: SceneSpec;
    try {
      spec = JSON.parse(text) as SceneSpec;
    } catch (err) {
      setWarning(null);
      setError(`Not valid JSON: ${err instanceof Error ? err.message : String(err)}`);
      return;
    }
    try {
      const grid: Grid =
        gridKind === "square"
          ? createSquareGrid(cols.value, rows.value)
          : createHexGrid(cols.value, rows.value, gridKind === "hex-pointy" ? "pointy" : "flat");
      const warnings: string[] = [];
      if (cols.clamped) warnings.push(`columns limited to ${cols.value}`);
      if (rows.clamped) warnings.push(`rows limited to ${rows.value}`);
      if (cols.rounded) warnings.push(`columns rounded to ${cols.value}`);
      if (rows.rounded) warnings.push(`rows rounded to ${rows.value}`);
      const scene = evaluateScene(grid, spec, {
        seed: 1,
        onNonFinite: (layer, property, count, total) =>
          warnings.push(`layer ${layer + 1} ${property}: ${count} of ${total} cells were not finite numbers; the default is used there`),
      });
      // Resizing clears the canvas, so only do it once evaluation has succeeded.
      const scale = Math.min(SIZE / grid.width, MAX_CANVAS_HEIGHT / grid.height);
      canvas.width = Math.max(1, Math.round(grid.width * scale));
      canvas.height = Math.max(1, Math.round(grid.height * scale));
      if (scale < SIZE / grid.width) warnings.push(`canvas height limited to ${MAX_CANVAS_HEIGHT} px; width reduced to ${canvas.width} px`);
      renderScene(ctx, grid, scene, canvas.width, canvas.height);
      setError(null);
      setWarning(warnings.length > 0 ? warnings.join("; ") : null);
    } catch (err) {
      // Keep the last good frame on screen; show the message.
      setWarning(null);
      setError(describeError(err));
    }
  }, [text, gridKind, colsText, rowsText]);

  const loadExample = (index: string) => {
    setExample(index);
    const ex = EXAMPLES[Number(index)];
    if (!ex) return;
    setGridKind(ex.grid.kind);
    setColsText(String(ex.grid.cols));
    setRowsText(String(ex.grid.rows));
    setText(ex.scene);
  };

  return (
    <div style={{ display: "flex", gap: 16, padding: 16, alignItems: "flex-start" }}>
      <canvas ref={canvasRef} />
      <div style={{ flex: 1, maxWidth: 560 }}>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 8, alignItems: "center" }}>
          <label htmlFor="example">example </label>
          <select id="example" value={example} onChange={(e) => loadExample(e.target.value)}>
            <option value="">(choose to load)</option>
            {EXAMPLES.map((ex, i) => (
              <option key={ex.label} value={String(i)}>{ex.label}</option>
            ))}
          </select>
          <label htmlFor="grid-kind">grid </label>
          <select id="grid-kind" value={gridKind} onChange={(e) => setGridKind(e.target.value as GridKindChoice)}>
            <option value="square">Square</option>
            <option value="hex-flat">Hex, flat-top</option>
            <option value="hex-pointy">Hex, pointy-top</option>
          </select>
          <label htmlFor="cols">columns </label>
          <input id="cols" type="number" min={MIN_DIM} max={MAX_DIM} value={colsText} onChange={(e) => setColsText(e.target.value)} style={{ width: 64 }} />
          <label htmlFor="rows">rows </label>
          <input id="rows" type="number" min={MIN_DIM} max={MAX_DIM} value={rowsText} onChange={(e) => setRowsText(e.target.value)} style={{ width: 64 }} />
        </div>
        <label htmlFor="scene">scene (JSON: a background and a list of layers, drawn in order)</label>
        <textarea
          id="scene"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={30}
          spellCheck={false}
          style={{ width: "100%", fontFamily: "monospace", fontSize: 12, marginTop: 4 }}
        />
        {error && <p role="alert" style={{ color: "#f66" }}>{error}</p>}
        {warning && <p role="status" style={{ color: "#fc6" }}>{warning}</p>}
        <p style={{ opacity: 0.6, fontSize: 13 }}>
          Shapes: {listShapes().map((s) => s.name).join(", ")}. Layer properties: {listProperties().map((p) => p.name).join(" ")}.
          Variables: x y u v r theta t, and q s (hex grids only). Functions: {Object.keys(FUNCTION_ARITY).join(" ")}.
        </p>
      </div>
    </div>
  );
}
