import type { CanvasJob, CanvasResult, JobOutput } from "./canvasJob";
import type { FrameInput } from "./evaluate";

/** The part of a `Worker` the engine uses (tests substitute a fake). */
export interface WorkerLike {
  postMessage(job: CanvasJob): void;
  terminate(): void;
  onmessage: ((e: { data: JobOutput }) => void) | null;
  onerror: ((e: unknown) => void) | null;
  onmessageerror: ((e: unknown) => void) | null;
}

/** What to evaluate: a job without its id (the engine numbers them). */
export interface JobRequest {
  input: FrameInput;
  targetWidth: number;
  visible?: readonly number[];
}

export interface WorkerEngine<T> {
  /** Ask for a picture. `token` comes back with its result. Only the newest request waits while one runs. */
  submit(request: JobRequest, token: T): void;
  /** Stops the worker; nothing is delivered afterwards. */
  dispose(): void;
}

export interface WorkerEngineOptions<T> {
  makeWorker: () => WorkerLike;
  onResult(token: T, result: CanvasResult): void;
  /** The worker could not be created or crashed. Called once; the engine does nothing after it. */
  onFailure(error: unknown): void;
}

function toResult(out: JobOutput): CanvasResult {
  if (!out.ok) {
    const { id: _id, ...failure } = out;
    return failure;
  }
  const { id: _id, bitmap, ...info } = out;
  let released = false;
  return {
    ...info,
    ok: true,
    // A released bitmap is closed and cannot be drawn; the canvas keeps the pixels it already has.
    draw: (ctx) => { if (!released) ctx.drawImage(bitmap, 0, 0); },
    release: () => {
      if (released) return;
      released = true;
      bitmap.close?.();
    },
  };
}

/**
 * Runs canvas jobs in a worker, one at a time. A request that arrives while a job runs waits, and a newer one
 * replaces it (latest wins). The answer of the job in flight is delivered even when a newer request waits, so a
 * stream of edits still shows progress; an answer that is not for the job in flight is ignored.
 */
export function createWorkerEngine<T>({ makeWorker, onResult, onFailure }: WorkerEngineOptions<T>): WorkerEngine<T> {
  let worker: WorkerLike | null = null;
  let done = false; // failed or disposed
  let nextId = 1;
  let inFlight: { id: number; token: T } | null = null;
  let waiting: { request: JobRequest; token: T } | null = null;

  const stop = () => {
    done = true;
    worker?.terminate();
    inFlight = waiting = null;
  };
  const fail = (error: unknown) => {
    if (done) return;
    stop();
    onFailure(error);
  };
  const post = (request: JobRequest, token: T) => {
    inFlight = { id: nextId++, token };
    worker!.postMessage({ id: inFlight.id, input: request.input, targetWidth: request.targetWidth, ...(request.visible !== undefined ? { visible: request.visible } : {}) });
  };

  try {
    worker = makeWorker();
  } catch (error) {
    fail(error);
    return { submit() {}, dispose() {} };
  }
  worker.onmessage = (e) => {
    if (done) return;
    const out = e.data;
    if (!inFlight || out.id !== inFlight.id) {
      if (out.ok) out.bitmap.close?.();
      return;
    }
    const { token } = inFlight;
    inFlight = null;
    if (waiting) {
      const next = waiting;
      waiting = null;
      post(next.request, next.token);
    }
    onResult(token, toResult(out));
  };
  worker.onerror = fail;
  worker.onmessageerror = fail;

  return {
    submit(request, token) {
      if (done) return;
      if (inFlight) waiting = { request, token };
      else post(request, token);
    },
    dispose: stop,
  };
}

/** The pieces of the browser the choice looks at (tests pass a stand-in). */
interface Env {
  Worker?: unknown;
  OffscreenCanvas?: unknown;
}

/**
 * The worker engine's factory when this environment can run it (a `Worker`, and an `OffscreenCanvas` with a 2d
 * context), otherwise null: the caller then evaluates on the main thread.
 */
export function chooseEngine(env: Env = globalThis as Env): { makeWorker: () => WorkerLike } | null {
  if (typeof env.Worker !== "function" || typeof env.OffscreenCanvas !== "function") return null;
  try {
    const probe = new (env.OffscreenCanvas as new (w: number, h: number) => { getContext(kind: string): unknown })(1, 1);
    if (!probe.getContext("2d")) return null;
  } catch {
    return null;
  }
  // The URL form is what Vite recognises and bundles as a module worker.
  return { makeWorker: () => new Worker(new URL("./canvasWorker.ts", import.meta.url), { type: "module" }) as unknown as WorkerLike };
}
