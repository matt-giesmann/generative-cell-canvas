import { describe, expect, it } from "vitest";
import { BRIDGE_LIMITS } from "./limits";

describe("BRIDGE_LIMITS", () => {
  it("pins every number", () => {
    expect(BRIDGE_LIMITS).toEqual({
      helloTimeoutMs: 5_000,
      heartbeatMs: 15_000,
      maxInboundBytes: 4 * 1024 * 1024,
      maxOutboundChars: 1_200_000,
      maxQueued: 8,
      timeoutMs: { get_state: 10_000, set_preset: 20_000, apply_edits: 20_000, screenshot: 30_000 },
      inboundMessagesPer10s: 200,
      maxPendingHellos: 2,
      badTokensBeforeLockout: 5,
      badTokenWindowMs: 60_000,
      lockoutMs: 30_000,
      screenshot: { defaultWidth: 800, minWidth: 16, maxWidth: 1600, maxBytes: 2_000_000 },
      maxPresetChars: 1_000_000,
      maxEditsPerBatch: 100,
      tabMutationsPerSecond: 10,
      maxGridSide: 100,
      minSeed: -2_147_483_648,
      maxSeed: 2_147_483_647,
    });
  });

  it("keeps the numbers the other packages must agree with", () => {
    expect(BRIDGE_LIMITS.maxPresetChars).toBe(1_000_000);
    expect(BRIDGE_LIMITS.screenshot.maxBytes).toBe(2_000_000);
    expect(BRIDGE_LIMITS.screenshot.maxWidth).toBe(1600);
    expect(BRIDGE_LIMITS.screenshot.defaultWidth).toBe(800);
    expect(BRIDGE_LIMITS.minSeed).toBe(-(2 ** 31));
    expect(BRIDGE_LIMITS.maxSeed).toBe(2 ** 31 - 1);
  });

  it("is frozen", () => {
    expect(Object.isFrozen(BRIDGE_LIMITS)).toBe(true);
  });
});
