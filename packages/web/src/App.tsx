import { useEffect, useRef, useState } from "react";
import { createSquareGrid, evaluateScene, renderScene, FormulaError, PipelineError, FUNCTION_ARITY } from "@gcc/core";

const SIZE = 600;
const COLS = 100;
const ROWS = 100;

export function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [formula, setFormula] = useState("(x + y) * 3 + noise(u * 5, v * 5) * 120");
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    try {
      const grid = createSquareGrid(COLS, ROWS);
      const warnings: string[] = [];
      const scene = evaluateScene(
        grid,
        { layers: [{ shape: "polygon", formulas: { sides: "4", size: "sqrt(2)", rotation: "pi / 4", fillSat: "0.7", fillLight: "0.5", fillHue: formula } }] },
        {
          seed: 1,
          onNonFinite: (_layer, property, count, total) =>
            warnings.push(`${count} of ${total} cells gave a non-finite result for '${property}'; the default is used there`),
        }
      );
      renderScene(ctx, grid, scene, SIZE, SIZE);
      setError(null);
      setWarning(warnings.length > 0 ? warnings.join("; ") : null);
    } catch (err) {
      // Keep the last good frame on screen; show the message. A PipelineError
      // (for example a bad slider name) shows its message as is; other errors
      // (for example a RangeError from grid sizing) are shown the same way
      // instead of crashing the page. A zero-width range (start == end) means
      // "at this position", for example the end of an unfinished formula.
      if (err instanceof FormulaError) {
        const where = err.start === err.end ? `at char ${err.start}` : `chars ${err.start}-${err.end}`;
        setError(`${err.message} (${where})`);
      } else if (err instanceof PipelineError) {
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : String(err));
      }
    }
  }, [formula]);

  return (
    <div style={{ display: "flex", gap: 16, padding: 16 }}>
      <canvas ref={canvasRef} width={SIZE} height={SIZE} />
      <div style={{ flex: 1, maxWidth: 480 }}>
        <label htmlFor="hue">hue formula</label>
        <textarea
          id="hue"
          value={formula}
          onChange={(e) => setFormula(e.target.value)}
          rows={4}
          style={{ width: "100%", fontFamily: "monospace", marginTop: 4 }}
        />
        {error && <p role="alert" style={{ color: "#f66" }}>{error}</p>}
        {warning && <p role="status" style={{ color: "#fc6" }}>{warning}</p>}
        <p style={{ opacity: 0.6, fontSize: 13 }}>
          Variables: x y u v r theta t. Functions: {Object.keys(FUNCTION_ARITY).join(" ")}.
        </p>
      </div>
    </div>
  );
}
