import { describe, expect, it } from "vitest";
import { resolveAgentEnabled } from "./agentFlag";

describe("resolveAgentEnabled", () => {
  it("is on in dev and off in production by default", () => {
    expect(resolveAgentEnabled(undefined, true)).toBe(true);
    expect(resolveAgentEnabled(undefined, false)).toBe(false);
  });
  it("lets VITE_ENABLE_AGENT override both ways", () => {
    expect(resolveAgentEnabled("1", false)).toBe(true);
    expect(resolveAgentEnabled("true", false)).toBe(true);
    expect(resolveAgentEnabled("0", true)).toBe(false);
    expect(resolveAgentEnabled("false", true)).toBe(false);
  });
  it("treats an unrecognised value like unset", () => {
    expect(resolveAgentEnabled("maybe", true)).toBe(true);
    expect(resolveAgentEnabled("", false)).toBe(false);
  });
});
