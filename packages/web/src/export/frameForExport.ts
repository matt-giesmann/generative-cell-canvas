import { computeFrame, type FrameInput, type FrameResult } from "../evaluate";

let last: { input: FrameInput; compute: (input: FrameInput) => FrameResult; result: FrameResult } | null = null;

/**
 * The full frame to export (or send to the agent): always computed from the CURRENT editor input, on this thread,
 * never from what is on screen (the canvas may be stale, or drawn through the spotlight, or computed in a worker
 * and kept only as a picture). If the input does not evaluate the caller refuses; the last good image is never exported.
 * One result is kept, keyed by the identity of `input`, so repeated calls on an unchanged input do not recompute.
 */
export function frameForExport(input: FrameInput, compute: (input: FrameInput) => FrameResult = computeFrame): FrameResult {
  if (last && last.input === input && last.compute === compute) return last.result;
  const result = compute(input);
  last = { input, compute, result };
  return result;
}
