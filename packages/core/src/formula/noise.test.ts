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
    let differs = false;
    for (let i = 0; i < 50; i++) {
      if (a(i * 0.7, i * 1.3) !== b(i * 0.7, i * 1.3)) differs = true;
    }
    expect(differs).toBe(true);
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
});
