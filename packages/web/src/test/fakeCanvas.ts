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
    ellipse: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    /** One opaque black pixel, or a transparent one when `canvasBehavior.deadCanvas` is set (a canvas that failed silently). */
    getImageData: vi.fn((_x: number, _y: number, _w: number, _h: number) => ({
      data: Uint8ClampedArray.of(0, 0, 0, canvasBehavior.deadCanvas ? 0 : 255),
    })),
  };
  return ctx;
}

/** Switches that make the fake canvas fail like a real browser can. `setup.ts` resets them after every test. */
export const canvasBehavior = { toBlobNull: false, noContext: false, deadCanvas: false };

export function resetCanvasBehavior(): void {
  canvasBehavior.toBlobNull = false;
  canvasBehavior.noContext = false;
  canvasBehavior.deadCanvas = false;
}

export type FakeContext = ReturnType<typeof makeFakeContext>;

let contexts = new WeakMap<HTMLCanvasElement, FakeContext>();

/** Make `canvas.getContext("2d")` return a per-canvas fake and `canvas.toBlob` produce a fake PNG. Call once from the test setup. */
export function installFakeCanvas(): void {
  contexts = new WeakMap();
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
    if (canvasBehavior.noContext) return null;
    let ctx = contexts.get(this);
    if (!ctx) {
      ctx = makeFakeContext();
      contexts.set(this, ctx);
    }
    return ctx;
  } as unknown as typeof HTMLCanvasElement.prototype.getContext;
  // jsdom's toBlob is "not implemented". The fake blob's text records the size at the time of the call.
  HTMLCanvasElement.prototype.toBlob = function (this: HTMLCanvasElement, callback: BlobCallback, type?: string) {
    const mime = type ?? "image/png";
    const blob = canvasBehavior.toBlobNull ? null : new Blob([`fake-png ${this.width}x${this.height} ${mime}`], { type: mime });
    queueMicrotask(() => callback(blob)); // a microtask: it keeps working under fake timers
  };
}

/** The fake context of a canvas (creating it if needed). */
export function contextOf(canvas: HTMLCanvasElement): FakeContext {
  return canvas.getContext("2d") as unknown as FakeContext;
}
