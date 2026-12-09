import { useEffect, useState, type RefObject } from "react";
import { MAX_PREVIEW_WIDTH, MIN_PREVIEW_WIDTH, SIZE } from "./evaluate";

/** Quiet time after the last resize before the picture is recomputed (the splitter fires many events). */
export const PREVIEW_DEBOUNCE_MS = 150;
const STEP = 50;

/**
 * The width to compute the picture at in sharp mode: the element's width times devicePixelRatio,
 * rounded to 50 px and clamped to 200..2000. Measured with a ResizeObserver and debounced.
 * Returns SIZE when disabled, before the first measurement, and where ResizeObserver is missing.
 */
export function usePreviewWidth(ref: RefObject<HTMLElement | null>, enabled: boolean): number {
  const [measured, setMeasured] = useState(SIZE);
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el || typeof ResizeObserver === "undefined") return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new ResizeObserver((entries) => {
      const width = entries[entries.length - 1]?.contentRect.width ?? 0;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!(width > 0)) return; // hidden or not laid out: keep the last width
        const target = Math.round((width * (window.devicePixelRatio || 1)) / STEP) * STEP;
        setMeasured(Math.min(MAX_PREVIEW_WIDTH, Math.max(MIN_PREVIEW_WIDTH, target)));
      }, PREVIEW_DEBOUNCE_MS);
    });
    observer.observe(el);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [ref, enabled]);
  return enabled ? measured : SIZE;
}
