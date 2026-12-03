import { useEffect, useRef } from "react";
import { renderScene } from "@gcc/core";
import type { Frame } from "../evaluate";

/** Draws `frame` to a canvas. A frame that is no longer current stays on screen until a newer good one replaces it. */
export function CanvasView({ frame }: { frame: Frame | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !frame) return;
    canvas.width = frame.width; // resizing clears the canvas, so do it only for a good frame
    canvas.height = frame.height;
    renderScene(ctx, frame.grid, frame.scene, frame.width, frame.height);
  }, [frame]);
  return <canvas ref={ref} aria-label="Generated image" className="block h-auto max-w-full self-start" />;
}
