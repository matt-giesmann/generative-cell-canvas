import { useEffect, useMemo, useRef, useState } from "react";
import { SIZE, parseDim, type FrameInput } from "./evaluate";
import { computeCanvasResult, type CanvasResult } from "./canvasJob";
import { spotlightIndexes, type EditorState } from "./state/editorState";

/** Trailing wait before a large grid is recomputed after an edit. */
export const FRAME_DELAY_MS = 120;

/** While edits keep arriving, a large grid is recomputed at least this often (measured from the first pending edit), so a slider drag stays live. */
export const MAX_WAIT_MS = 300;

/**
 * Grids up to this many cells (50 x 50) are recomputed at once. Evaluation cost is linear in the cell count
 * (150 to 380 ms per edit at 10,000 cells in a browser), so below this an edit costs well under the wait it would add.
 */
export const IMMEDIATE_CELLS = 2500;

/**
 * The fields that decide the image, as one object whose identity changes only when one of them does.
 * `selected` (the layer tab) is deliberately not part of it, so switching tabs does not redraw.
 */
export function useFrameInput(state: EditorState): FrameInput {
  const { gridKind, colsText, rowsText, seed, background, layers, sliders, equations, polygons } = state;
  return useMemo(
    () => ({ gridKind, colsText, rowsText, seed, background, layers, sliders, equations, polygons }),
    [gridKind, colsText, rowsText, seed, background, layers, sliders, equations, polygons]
  );
}

const shallowEqual = (a: object, b: object) => {
  const ka = Object.keys(a) as (keyof typeof a)[];
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === (b as typeof a)[k]);
};

const samePoints = (a: [number, number][], b: [number, number][]) => a === b || (a.length === b.length && a.every((p, i) => p[0] === b[i][0] && p[1] === b[i][1]));

/** Whether two inputs draw the same picture: everything but the layer names (names are content, not image; equation names and formulas, polygons and layer polygons are image). */
function sameImage(a: FrameInput, b: FrameInput): boolean {
  return (
    a.gridKind === b.gridKind && a.colsText === b.colsText && a.rowsText === b.rowsText && a.seed === b.seed &&
    shallowEqual(a.background, b.background) &&
    a.sliders.length === b.sliders.length && a.sliders.every((x, i) => x === b.sliders[i] || shallowEqual(x, b.sliders[i])) &&
    a.equations.length === b.equations.length && a.equations.every((x, i) => x === b.equations[i] || (x.name === b.equations[i].name && x.formula === b.equations[i].formula)) &&
    a.polygons.length === b.polygons.length &&
    a.polygons.every((x, i) => x === b.polygons[i] || (x.name === b.polygons[i].name && x.fillRule === b.polygons[i].fillRule && samePoints(x.points, b.polygons[i].points))) &&
    a.layers.length === b.layers.length &&
    a.layers.every((l, i) => {
      const m = b.layers[i];
      return l === m || (l.id === m.id && l.shape === m.shape && l.polygon === m.polygon && l.hidden === m.hidden && shallowEqual(l.formulas, m.formulas));
    })
  );
}

/**
 * The frame input as far as the picture is concerned: keeps the identity of the previous one when only a layer
 * name changed, so renaming a layer does not recompute the canvas. (The input handed to export and the agent
 * still has the names; this one only keys the computation.)
 */
function useImageInput(input: FrameInput): FrameInput {
  const [stable, setStable] = useState(input);
  if (stable !== input && !sameImage(stable, input)) setStable(input);
  return sameImage(stable, input) ? stable : input;
}

/** The spotlight as layer indexes (undefined when none), with the identity of the previous array while the indexes are the same. */
function useSpotlightFilter(state: EditorState): number[] | undefined {
  const next = spotlightIndexes(state);
  const prev = useRef(next);
  if (prev.current !== next && !(prev.current && next && prev.current.length === next.length && prev.current.every((v, i) => v === next[i]))) prev.current = next;
  return prev.current;
}

/** What the canvas draws: the image input plus the view filter. */
interface ViewInput {
  input: FrameInput;
  visible: number[] | undefined;
}

/** Cells in the grid the input describes; 0 when the size text is invalid (that is a cheap error). */
function cellCount({ input }: ViewInput): number {
  const cols = parseDim(input.colsText);
  const rows = parseDim(input.rowsText);
  return cols && rows ? cols.value * rows.value : 0;
}

/**
 * Evaluate the editor state for the CANVAS: the picture is drawn through the spotlight (`CanvasResult.viewLayers`), unlike
 * the input from `useFrameInput`, which exports and the agent use and which never carries it.
 * With `delayMs` 0 (the default) every change is computed during render, as before.
 * With a delay, edits to a grid above IMMEDIATE_CELLS wait until `delayMs` after the last change; meanwhile
 * `result` stays the result for the last computed input (the previous frame, or the previous error) and
 * `pending` is true. While edits keep arriving, a result is still computed at least every `maxWaitMs`.
 * `targetWidth` is the picture width to compute at; a change recomputes at once (the caller debounces it).
 */
export function useFrameState(state: EditorState, delayMs = 0, maxWaitMs = MAX_WAIT_MS, targetWidth: number = SIZE): { result: CanvasResult; pending: boolean } {
  const image = useImageInput(useFrameInput(state));
  const visible = useSpotlightFilter(state);
  // The spotlight is part of what is shown, so it goes through the same debounce as the rest.
  const input = useMemo<ViewInput>(() => ({ input: image, visible }), [image, visible]);
  const cells = useMemo(() => cellCount(input), [input]);
  const immediate = delayMs <= 0 || cells <= IMMEDIATE_CELLS;

  // `shown` is the last input that was computed. Immediate inputs are copied during render (React's
  // documented adjust-state-during-render pattern), so a later wait never falls back to an older input.
  const [shown, setShown] = useState(input);
  if (immediate && shown !== input) setShown(input);
  const effective = immediate ? input : shown;

  /** When the current burst of pending edits began (null when nothing is pending). */
  const burstStart = useRef<number | null>(null);
  useEffect(() => {
    if (immediate || shown === input) {
      burstStart.current = null;
      return;
    }
    const now = Date.now();
    burstStart.current ??= now;
    // Trailing: delayMs after the last edit; but never later than maxWaitMs after the burst began.
    const wait = Math.min(delayMs, Math.max(0, burstStart.current + maxWaitMs - now));
    const id = setTimeout(() => {
      burstStart.current = null; // the next edit starts a new window
      setShown(input);
    }, wait);
    return () => clearTimeout(id);
  }, [input, immediate, shown, delayMs, maxWaitMs]);

  const result = useMemo(() => computeCanvasResult(effective.input, targetWidth, effective.visible), [effective, targetWidth]);
  return { result, pending: effective !== input };
}

/** The synchronous path: every change is computed during render. */
export function useFrame(state: EditorState): CanvasResult {
  return useFrameState(state, 0).result;
}
