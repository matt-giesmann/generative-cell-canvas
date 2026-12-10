import { useEffect, useId, useRef, useState } from "react";
import { PRESET_LIMITS, type FillRule } from "@gcc/core";
import { clientToPoint, nearestEdgeInsert, snap, VIEW_EXTENT, type Pt } from "../state/polygonTools";

const MIN_POINTS = 3;
const NUDGE = 0.02;
const NUDGE_BIG = 0.1;
const HIT_RADIUS = 0.14;

const fmt = (v: number) => String(Math.round(v * 1000) / 1000);
const clamp = (v: number, lim: number) => Math.max(-lim, Math.min(lim, v));
const tidy = (v: number) => Number(v.toFixed(6)) + 0;

interface Props {
  name: string;
  points: Pt[];
  fillRule: FillRule;
  onChange: (points: Pt[]) => void;
}

const LINES = Array.from({ length: 25 }, (_, i) => Math.round((i - 12) * 10) / 100);

/**
 * The point editor: drag a point to move it, click empty space to insert one after the nearest edge,
 * arrow keys nudge a focused point, Delete or a double-click removes it. The polygon is drawn filled with its fill rule.
 */
export function PolygonCanvas({ name, points, fillRule, onChange }: Props) {
  const [snapOn, setSnapOn] = useState(false);
  const [status, setStatus] = useState("");
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ index: number; pointerId: number } | null>(null);
  const latest = useRef(points);
  latest.current = points;
  const focusIndex = useRef<number | null>(null);
  const hintId = useId();

  // After a removal the focused handle is gone; put focus on a neighbour.
  useEffect(() => {
    if (focusIndex.current === null) return;
    const i = focusIndex.current;
    focusIndex.current = null;
    svgRef.current?.querySelector<SVGElement>(`[role="button"][data-point="${i}"]`)?.focus();
  }, [points]);

  const place = (clientX: number, clientY: number): Pt => {
    const rect = svgRef.current!.getBoundingClientRect();
    const p = clientToPoint(clientX, clientY, rect);
    const q: Pt = snapOn ? [snap(p[0]), snap(p[1])] : [tidy(p[0]), tidy(p[1])];
    return [clamp(q[0], VIEW_EXTENT), clamp(q[1], VIEW_EXTENT)];
  };
  const pointIndexOf = (target: EventTarget | null): number | null => {
    const attr = target instanceof Element ? target.closest("[data-point]")?.getAttribute("data-point") : null;
    return attr == null ? null : Number(attr);
  };
  const remove = (i: number) => {
    if (latest.current.length <= MIN_POINTS) { setStatus(`A polygon needs at least ${MIN_POINTS} points`); return; }
    setStatus(`Point ${i + 1} removed`);
    focusIndex.current = Math.min(i, latest.current.length - 2);
    onChange(latest.current.filter((_, k) => k !== i));
  };
  const capture = (e: React.PointerEvent, index: number) => {
    drag.current = { index, pointerId: e.pointerId };
    try { svgRef.current?.setPointerCapture?.(e.pointerId); } catch { /* the pointer is not active (synthetic event) */ }
  };

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const hit = pointIndexOf(e.target);
    setStatus("");
    if (hit !== null) { capture(e, hit); return; }
    const pts = latest.current;
    if (pts.length >= PRESET_LIMITS.polygonPoints) { setStatus(`A polygon can have at most ${PRESET_LIMITS.polygonPoints} points`); return; }
    const p = place(e.clientX, e.clientY);
    const after = nearestEdgeInsert(pts, p);
    latest.current = [...pts.slice(0, after + 1), p, ...pts.slice(after + 1)];
    onChange(latest.current);
    setStatus(`Point ${after + 2} added`);
    capture(e, after + 1);
  };
  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d || d.index >= latest.current.length) return;
    const p = place(e.clientX, e.clientY);
    const cur = latest.current[d.index];
    if (cur[0] === p[0] && cur[1] === p[1]) return;
    latest.current = latest.current.map((q, k) => (k === d.index ? p : q));
    onChange(latest.current);
  };
  const endDrag = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drag.current) return;
    try { svgRef.current?.releasePointerCapture?.(drag.current.pointerId); } catch { /* already released */ }
    drag.current = null;
    void e;
  };
  // A pressed pointer is captured by the svg, so the browser reports the click on the svg and not on the handle;
  // find the point under the pointer by position when the target is not a handle.
  const onDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    let i = pointIndexOf(e.target);
    if (i === null && svgRef.current) {
      const p = clientToPoint(e.clientX, e.clientY, svgRef.current.getBoundingClientRect());
      let best = HIT_RADIUS;
      latest.current.forEach((q, k) => {
        const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (d <= best) { best = d; i = k; }
      });
    }
    if (i !== null) remove(i);
  };
  const onKeyDown = (e: React.KeyboardEvent<SVGElement>, i: number) => {
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); remove(i); return; }
    const step = e.shiftKey ? NUDGE_BIG : NUDGE;
    const d: Pt | null = e.key === "ArrowLeft" ? [-step, 0] : e.key === "ArrowRight" ? [step, 0] : e.key === "ArrowUp" ? [0, -step] : e.key === "ArrowDown" ? [0, step] : null;
    if (!d) return;
    e.preventDefault();
    const lim = PRESET_LIMITS.polygonCoordinate;
    const [x, y] = latest.current[i];
    const next: Pt = [clamp(tidy(x + d[0]), lim), clamp(tidy(y + d[1]), lim)];
    if (next[0] === x && next[1] === y) return;
    onChange(latest.current.map((q, k) => (k === i ? next : q)));
  };

  return (
    <div className="flex flex-col gap-1">
      <svg
        ref={svgRef}
        role="group"
        aria-label={`${name} point editor`}
        aria-describedby={hintId}
        viewBox={`${-VIEW_EXTENT} ${-VIEW_EXTENT} ${2 * VIEW_EXTENT} ${2 * VIEW_EXTENT}`}
        className="aspect-square w-full min-w-40 max-w-60 cursor-crosshair touch-none self-center rounded border border-neutral-700 bg-neutral-950"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={onDoubleClick}
      >
        <g aria-hidden="true" pointerEvents="none">
          {LINES.map((v) => {
            const major = Math.abs(v * 2 - Math.round(v * 2)) < 1e-9;
            const zero = v === 0;
            const cls = zero ? "stroke-neutral-400" : major ? "stroke-neutral-600" : "stroke-neutral-800";
            return (
              <g key={v} className={cls} strokeWidth={1} vectorEffect="non-scaling-stroke">
                <line x1={v} y1={-VIEW_EXTENT} x2={v} y2={VIEW_EXTENT} vectorEffect="non-scaling-stroke" />
                <line x1={-VIEW_EXTENT} y1={v} x2={VIEW_EXTENT} y2={v} vectorEffect="non-scaling-stroke" />
              </g>
            );
          })}
          <rect x={-1} y={-1} width={2} height={2} fill="none" strokeDasharray="4 3" className="stroke-neutral-500" vectorEffect="non-scaling-stroke" />
          <polygon points={points.map(([x, y]) => `${x},${y}`).join(" ")} fillRule={fillRule} className="fill-sky-400/40 stroke-sky-300" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </g>
        {points.map(([x, y], i) => (
          <g key={i}>
            <circle cx={x} cy={y} r={HIT_RADIUS} fill="transparent" data-point={i} className="cursor-grab" />
            <circle
              cx={x} cy={y} r={0.07}
              data-point={i}
              role="button"
              tabIndex={0}
              aria-label={`Point ${i + 1} (${fmt(x)}, ${fmt(y)})`}
              className="cursor-grab fill-white stroke-sky-600 outline-none focus:stroke-amber-300 focus:[stroke-width:3px]"
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
              onKeyDown={(e) => onKeyDown(e, i)}
            />
          </g>
        ))}
      </svg>
      <p id={hintId} className="text-xs text-neutral-400">Drag a point to move it. Click empty space to add a point. Arrow keys nudge a focused point (Shift for bigger steps). Delete or double-click removes it.</p>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={snapOn} onChange={(e) => setSnapOn(e.target.checked)} />
        Snap to grid
      </label>
      <p role="status" className="min-h-4 text-xs text-amber-300">{status}</p>
    </div>
  );
}
