/// <reference lib="webworker" />
import { runCanvasJob, type CanvasJob } from "./canvasJob";

// A module worker: receives one job, answers with one result, the bitmap transferred (not copied).
self.onmessage = (e: MessageEvent<CanvasJob>) => {
  const out = runCanvasJob(e.data, (w, h) => new OffscreenCanvas(w, h) as never);
  if (out.ok) (self as unknown as Worker).postMessage(out, [out.bitmap]);
  else (self as unknown as Worker).postMessage(out);
};
