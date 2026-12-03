import { describe, it, expect } from "vitest";
import { createNoise } from "./noise";

describe("createNoise", () => {
  it("is deterministic for the same seed", () => {
    const a = createNoise(7);
    const b = createNoise(7);
    expect(a(1.3, 2.7)).toBe(b(1.3, 2.7));
  });

  it("differs between seeds", () => {
    const a = createNoise(1);
    const b = createNoise(2);
    let differing = 0;
    for (let i = 0; i < 50; i++) {
      if (a(i * 0.7, i * 1.3) !== b(i * 0.7, i * 1.3)) differing++;
    }
    expect(differing).toBeGreaterThan(25);
  });

  it("stays within 0..1", () => {
    const n = createNoise(3);
    for (let i = 0; i < 500; i++) {
      const v = n(i * 0.37, i * 0.91);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it("is continuous", () => {
    const n = createNoise(5);
    expect(Math.abs(n(0.5, 0.5) - n(0.5001, 0.5))).toBeLessThan(0.01);
  });

  it("is continuous across cell borders", () => {
    const n = createNoise(5);
    expect(Math.abs(n(1 - 1e-6, 0.3) - n(1 + 1e-6, 0.3))).toBeLessThan(1e-4);
  });

  it("midpoint of a cell is the mean of its four corners", () => {
    const n = createNoise(9);
    const mean = (n(0, 0) + n(1, 0) + n(0, 1) + n(1, 1)) / 4;
    expect(n(0.5, 0.5)).toBeCloseTo(mean, 12);
  });

  it("stays finite and within 0..1 for negative and large coordinates", () => {
    const n = createNoise(11);
    const coords: number[] = [1e6, -1e6, 1e6 + 0.5, -1e6 - 0.5];
    for (let i = -1000; i <= 1000; i += 37) coords.push(i + 0.123);
    for (const x of coords) {
      for (const y of coords) {
        const v = n(x, y);
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });

  // Golden values: guard against accidental hash-constant changes and
  // serve as reference points for later GLSL parity checks.
  it("matches pinned golden values", () => {
    const n = createNoise(1);
    expect(n(0.5, 0.5)).toBeCloseTo(0.36654587535107175, 12);
    expect(n(-3.25, 7.75)).toBeCloseTo(0.71322778971838163, 12);
    expect(n(100.1, 200.9)).toBeCloseTo(0.27639317133426511, 12);
  });

  it("returns the same value when one instance is called twice", () => {
    const n = createNoise(4);
    expect(n(2.2, 3.3)).toBe(n(2.2, 3.3));
  });

  it("treats the seed as a 32-bit integer", () => {
    expect(createNoise(1.5)(2.2, 3.3)).toBe(createNoise(1)(2.2, 3.3));
  });

  it("returns NaN for non-finite input", () => {
    expect(createNoise(1)(NaN, 1)).toBeNaN();
  });
});
