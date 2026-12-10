import { computeFrame, type FrameInput, type FrameResult } from "../evaluate";

/**
 * The frame to export: always the one for the CURRENT editor input.
 * - Not pending: the shown result is for the current input, so it is reused (no second evaluation; the scene
 *   was already evaluated for the screen). A shown error is returned as it is.
 * - A canvas frame drawn through the spotlight (`viewLayers`) is for the screen only: the full input is evaluated instead.
 * - Pending (a large grid is mid-debounce): the shown result is stale, so the current input is evaluated now.
 *   If that is an error, the caller refuses the export; the last good image is never exported.
 */
export function frameForExport(
  input: FrameInput,
  shown: FrameResult,
  pending: boolean,
  compute: (input: FrameInput) => FrameResult = computeFrame
): FrameResult {
  return pending || (shown.ok && shown.frame.viewLayers !== undefined) ? compute(input) : shown;
}
