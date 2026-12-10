import type { CanvasJob, JobOutput } from "../canvasJob";
import type { WorkerLike } from "../workerEngine";

/** A stand-in for the canvas worker: it records the jobs posted to it and answers only when the test says so. */
export class FakeWorker implements WorkerLike {
  posted: CanvasJob[] = [];
  terminated = false;
  onmessage: ((e: { data: JobOutput }) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  onmessageerror: ((e: unknown) => void) | null = null;
  postMessage(job: CanvasJob): void {
    this.posted.push(job);
  }
  terminate(): void {
    this.terminated = true;
  }
  /** Deliver an answer for the job with this id (a good one unless `extra` says otherwise). */
  reply(id: number, extra: Partial<Extract<JobOutput, { ok: true }>> | { ok: false; error: string } = {}): ImageBitmap {
    const bitmap = { close: () => { (bitmap as unknown as { closed: boolean }).closed = true; } } as unknown as ImageBitmap;
    const base = { id, ok: true, width: 40, height: 30, warnings: [], grid: { cols: 4, rows: 3, width: 4, height: 3 }, svgBytes: 100, bitmap };
    const data = "ok" in extra && extra.ok === false ? { id, ...extra } : { ...base, ...extra };
    this.onmessage?.({ data: data as JobOutput });
    return bitmap;
  }
  fail(): void {
    this.onerror?.(new Error("worker crashed"));
  }
}
