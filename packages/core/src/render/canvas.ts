/**
 * The slice of the Canvas 2D API the renderer uses. A browser
 * CanvasRenderingContext2D and a Node canvas context both satisfy it, which
 * keeps core free of DOM types.
 *
 * `fillStyle` is write-only as far as the renderer is concerned: it assigns a
 * CSS color string and never reads it back. The getter is typed `unknown` so
 * that real contexts, whose fillStyle also admits CanvasGradient and
 * CanvasPattern, are assignable without core naming those DOM types.
 */
export interface Ctx2D {
  get fillStyle(): unknown;
  set fillStyle(value: string);
  fillRect(x: number, y: number, w: number, h: number): void;
}
