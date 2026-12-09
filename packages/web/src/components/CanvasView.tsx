import { useEffect, useRef } from "react";
import { renderScene } from "@gcc/core";
import type { Frame } from "../evaluate";
import type { PreviewMode } from "../previewMode";

/** fit and sharp fill the pane (sharp's bitmap is bigger, so the stretch is a shrink); fixed is at most its natural size. */
const CLASS: Record<PreviewMode, string> = {
  fit: "block h-auto w-full self-start",
  sharp: "block h-auto w-full self-start",
  fixed: "block h-auto max-w-full self-start",
};

/** Draws `frame` to a canvas. A frame that is no longer current stays on screen until a newer good one replaces it. */
export function CanvasView({ frame, mode = "fixed" }: { frame: Frame | null; mode?: PreviewMode }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !frame) return;
    canvas.width = frame.width; // resizing clears the canvas, so do it only for a good frame
    canvas.height = frame.height;
    renderScene(ctx, frame.grid, frame.scene, frame.width, frame.height);
  }, [frame]);
  return <canvas ref={ref} aria-label="Generated image" className={CLASS[mode]} />;
}
