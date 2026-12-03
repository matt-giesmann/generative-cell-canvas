import { useEffect, useRef, useState } from "react";
import {
  createSquareGrid, evaluateScene, renderScene, listProperties, listShapes,
  FormulaError, PipelineError, FUNCTION_ARITY, type SceneSpec,
} from "@gcc/core";

const SIZE = 600;
const COLS = 20;
const ROWS = 20;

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
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    let spec: SceneSpec;
    try {
      spec = JSON.parse(text) as SceneSpec;
    } catch (err) {
      setWarning(null);
      setError(`Not valid JSON: ${err instanceof Error ? err.message : String(err)}`);
      return;
    }
    try {
      const grid = createSquareGrid(COLS, ROWS);
      const warnings: string[] = [];
      const scene = evaluateScene(grid, spec, {
        seed: 1,
        onNonFinite: (layer, property, count, total) =>
          warnings.push(`layer ${layer + 1} ${property}: ${count} of ${total} cells were not finite numbers; the default is used there`),
      });
      renderScene(ctx, grid, scene, SIZE, SIZE);
      setError(null);
      setWarning(warnings.length > 0 ? warnings.join("; ") : null);
    } catch (err) {
      // Keep the last good frame on screen; show the message.
      setWarning(null);
      setError(describeError(err));
    }
  }, [text]);

  return (
    <div style={{ display: "flex", gap: 16, padding: 16 }}>
      <canvas ref={canvasRef} width={SIZE} height={SIZE} />
      <div style={{ flex: 1, maxWidth: 560 }}>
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
          Variables: x y u v r theta t. Functions: {Object.keys(FUNCTION_ARITY).join(" ")}.
        </p>
      </div>
    </div>
  );
}
