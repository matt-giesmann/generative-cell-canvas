import { useEffect, useMemo, useRef, useState } from "react";
import { SIZE, parseDim, type FrameInput } from "./evaluate";
import { computeCanvasResult, type CanvasResult, type GoodCanvasResult } from "./canvasJob";
import { chooseEngine, createWorkerEngine, type WorkerEngine, type WorkerLike } from "./workerEngine";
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
  const { gridKind, colsText, rowsText, seed, background, layers, sliders, equations, polygons, guides } = state;
  return useMemo(
    () => ({ gridKind, colsText, rowsText, seed, background, layers, sliders, equations, polygons, guides }),
    [gridKind, colsText, rowsText, seed, background, layers, sliders, equations, polygons, guides]
  );
}

const shallowEqual = (a: object, b: object) => {
  const ka = Object.keys(a) as (keyof typeof a)[];
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === (b as typeof a)[k]);
};

const samePoints = (a: [number, number][], b: [number, number][]) => a === b || (a.length === b.length && a.every((p, i) => p[0] === b[i][0] && p[1] === b[i][1]));

/** Whether two inputs draw the same picture: everything but the layer names (names are content, not image; equation names and formulas, polygons, layer polygons and guides are image). */
function sameImage(a: FrameInput, b: FrameInput): boolean {
  return (
    a.gridKind === b.gridKind && a.colsText === b.colsText && a.rowsText === b.rowsText && a.seed === b.seed &&
    shallowEqual(a.background, b.background) &&
    a.sliders.length === b.sliders.length && a.sliders.every((x, i) => x === b.sliders[i] || shallowEqual(x, b.sliders[i])) &&
    a.equations.length === b.equations.length && a.equations.every((x, i) => x === b.equations[i] || (x.name === b.equations[i].name && x.formula === b.equations[i].formula)) &&
    a.guides.length === b.guides.length && a.guides.every((x, i) => x === b.guides[i] || (x.name === b.guides[i].name && x.path === b.guides[i].path)) &&
    a.polygons.length === b.polygons.length &&
    a.polygons.every((x, i) => x === b.polygons[i] || (x.name === b.polygons[i].name && x.fillRule === b.polygons[i].fillRule && x.path === b.polygons[i].path && samePoints(x.points, b.polygons[i].points))) &&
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

/** What the hooks that evaluate return. */
interface FrameState { result: CanvasResult; pending: boolean }

/**
 * The sync engine: everything is computed on this thread. With `active` false (the worker engine is in charge) it
 * computes nothing, but keeps `shown` current so that taking over (after a worker failure) starts from the current input.
 * With `delayMs` 0 every change is computed during render; with a delay, edits to a grid above IMMEDIATE_CELLS wait
 * until `delayMs` after the last change (at least every `maxWaitMs` while edits keep arriving), and meanwhile `result`
 * stays the result for the last computed input and `pending` is true.
 */
function useSyncFrame(input: ViewInput, targetWidth: number, delayMs: number, maxWaitMs: number, active: boolean): { result: CanvasResult | null; pending: boolean } {
  const cells = useMemo(() => cellCount(input), [input]);
  const immediate = delayMs <= 0 || cells <= IMMEDIATE_CELLS || !active;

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

  const result = useMemo(() => (active ? computeCanvasResult(effective.input, targetWidth, effective.visible) : null), [active, effective, targetWidth]);
  return { result, pending: effective !== input };
}

/**
 * The worker engine: every change is sent to the worker at once (no debounce); the newest request wins. The first
 * picture is computed here, so there is a result from the first render. `result` stays the last answer, and
 * `pending` is true until the answer for the current input arrives. A failing worker is reported through `onFailure`.
 */
function useWorkerFrame(input: ViewInput, targetWidth: number, factory: { makeWorker: () => WorkerLike } | null, onFailure: () => void): { result: CanvasResult | null; pending: boolean } {
  const active = factory !== null;
  /** One identity per (input, width): what an answer is matched against. */
  const job = useMemo(() => ({ input, targetWidth }), [input, targetWidth]);
  const [settled, setSettled] = useState<{ job: object; result: CanvasResult } | null>(() =>
    active ? { job, result: computeCanvasResult(input.input, targetWidth, input.visible) } : null
  );
  const engine = useRef<WorkerEngine<object> | null>(null);
  const failure = useRef(onFailure);
  failure.current = onFailure;

  useEffect(() => {
    if (!factory) return;
    const created = createWorkerEngine<object>({
      makeWorker: factory.makeWorker,
      onResult: (token, result) => setSettled({ job: token, result }),
      onFailure: () => failure.current(),
    });
    engine.current = created;
    return () => {
      created.dispose();
      engine.current = null;
    };
  }, [factory]);

  // A picture's bitmap is closed once a newer good picture has replaced it (a failed answer keeps the last good one,
  // which the canvas still shows), and the last one when the hook goes away. A released picture draws nothing.
  const lastGood = useRef<GoodCanvasResult | null>(null);
  const answer = settled?.result;
  useEffect(() => {
    if (!answer?.ok || answer === lastGood.current) return;
    lastGood.current?.release?.();
    lastGood.current = answer;
  }, [answer]);
  useEffect(() => () => lastGood.current?.release?.(), []);

  useEffect(() => {
    if (!active || settled?.job === job) return;
    engine.current?.submit({ input: job.input.input, targetWidth: job.targetWidth, visible: job.input.visible }, job);
    // `settled` is deliberately not a dependency: an answer must not resubmit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job, active]);

  return { result: settled?.result ?? null, pending: active && settled?.job !== job };
}

/**
 * Evaluate the editor state for the CANVAS: the picture is drawn through the spotlight (`CanvasResult.viewLayers`),
 * unlike the input from `useFrameInput`, which exports and the agent use and which never carries it.
 * `targetWidth` is the picture width to compute at; a change recomputes at once (the caller debounces it).
 * `engine` chooses where it is computed: by default a Web Worker when the browser has one (see `chooseEngine`) and
 * this thread otherwise; null forces this thread. The two engines are described at `useSyncFrame` and `useWorkerFrame`.
 * If the worker fails, evaluation continues on this thread for the rest of the session.
 */
export function useFrameState(
  state: EditorState,
  delayMs = 0,
  maxWaitMs = MAX_WAIT_MS,
  targetWidth: number = SIZE,
  engine?: { makeWorker: () => WorkerLike } | null
): FrameState {
  const image = useImageInput(useFrameInput(state));
  const visible = useSpotlightFilter(state);
  // The spotlight is part of what is shown, so it goes through the same debounce as the rest.
  const input = useMemo<ViewInput>(() => ({ input: image, visible }), [image, visible]);

  const [chosen] = useState(() => (engine === undefined ? chooseEngine() : engine));
  const [failed, setFailed] = useState(false);
  const factory = failed ? null : chosen;
  const sync = useSyncFrame(input, targetWidth, delayMs, maxWaitMs, factory === null);
  const worker = useWorkerFrame(input, targetWidth, factory, () => setFailed(true));
  return (factory ? worker : sync) as FrameState;
}

/** The synchronous path: every change is computed during render. */
export function useFrame(state: EditorState): CanvasResult {
  return useFrameState(state, 0).result;
}
