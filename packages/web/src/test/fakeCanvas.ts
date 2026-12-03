import { vi } from "vitest";

/** A stand-in 2D context: every drawing method is a spy, style properties are plain fields. */
export function makeFakeContext() {
  const fillStyles: string[] = [];
  const ctx = {
    fillStyle: "" as string,
    strokeStyle: "" as string,
    lineWidth: 1,
    lineJoin: "miter",
    miterLimit: 10,
    /** The fillStyle that was current at each fillRect call, in order. */
    fillStyles,
    fillRect: vi.fn((..._args: number[]) => {
      fillStyles.push(ctx.fillStyle);
    }),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
  };
  return ctx;
}

export type FakeContext = ReturnType<typeof makeFakeContext>;

let contexts = new WeakMap<HTMLCanvasElement, FakeContext>();

/** Make `canvas.getContext("2d")` return a per-canvas fake. Call once from the test setup. */
export function installFakeCanvas(): void {
  contexts = new WeakMap();
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
    let ctx = contexts.get(this);
    if (!ctx) {
      ctx = makeFakeContext();
      contexts.set(this, ctx);
    }
    return ctx;
  } as unknown as typeof HTMLCanvasElement.prototype.getContext;
}

/** The fake context of a canvas (creating it if needed). */
export function contextOf(canvas: HTMLCanvasElement): FakeContext {
  return canvas.getContext("2d") as unknown as FakeContext;
}
