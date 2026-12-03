import { useMemo } from "react";
import { computeFrame, type FrameResult } from "./evaluate";
import type { EditorState } from "./state/editorState";

/**
 * Evaluate the editor state, recomputing only when a field that affects the image changes.
 * `selected` (the layer tab) is deliberately not a dependency, so switching tabs does not redraw.
 */
export function useFrame(state: EditorState): FrameResult {
  const { gridKind, colsText, rowsText, seed, background, layers, sliders } = state;
  return useMemo(
    // `selected` and `nextId` do not affect the image, so rebuild from the image fields only.
    () => computeFrame({ gridKind, colsText, rowsText, seed, background, layers, sliders, selected: 0, nextId: 0 }),
    [gridKind, colsText, rowsText, seed, background, layers, sliders]
  );
}
