import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

export const MIN_LEFT = 280;
export const MIN_RIGHT = 320;
const KEY_STEP = 24;

/** Keep the left pane at least MIN_LEFT wide and leave at least MIN_RIGHT for the right pane. */
export function clampPaneWidth(width: number, total: number): number {
  const max = Math.max(MIN_LEFT, total - MIN_RIGHT);
  return Math.min(Math.max(width, MIN_LEFT), max);
}

export function SplitPane({ left, right, initialLeft = 640 }: { left: ReactNode; right: ReactNode; initialLeft?: number }) {
  const container = useRef<HTMLDivElement>(null);
  const [wanted, setWanted] = useState(initialLeft);
  const [dragging, setDragging] = useState(false);
  const [measured, setMeasured] = useState(0);
  // Track the container so a narrow window shrinks the left pane instead of squeezing the right one.
  useLayoutEffect(() => {
    const measure = () => setMeasured(container.current?.clientWidth ?? 0);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const total = () => measured || 1200; // fallback for jsdom / zero-width containers
  const leftWidth = clampPaneWidth(wanted, total());

  const set = (w: number) => setWanted(clampPaneWidth(w, total()));

  return (
    <div ref={container} className={`flex h-screen w-full overflow-hidden ${dragging ? "select-none" : ""}`}>
      <div className="relative min-w-0 overflow-auto p-4" style={{ width: leftWidth }}>{left}</div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize panes"
        aria-valuenow={leftWidth}
        aria-valuemin={MIN_LEFT}
        aria-valuemax={Math.max(MIN_LEFT, total() - MIN_RIGHT)}
        tabIndex={0}
        className={`w-1.5 shrink-0 cursor-col-resize touch-none ${dragging ? "bg-sky-600" : "bg-neutral-800 hover:bg-neutral-600 focus:bg-sky-600"}`}
        onPointerDown={(e) => { if (e.button !== 0) return; e.currentTarget.setPointerCapture?.(e.pointerId); setDragging(true); }}
        onPointerMove={(e) => {
          if (!dragging) return;
          const rect = container.current?.getBoundingClientRect();
          if (rect) set(e.clientX - rect.left);
        }}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        onLostPointerCapture={() => setDragging(false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") { e.preventDefault(); set(leftWidth - KEY_STEP); }
          if (e.key === "ArrowRight") { e.preventDefault(); set(leftWidth + KEY_STEP); }
        }}
      />
      <div className="relative min-w-0 flex-1 overflow-auto p-4">{right}</div>
    </div>
  );
}
