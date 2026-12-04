import { describe, expect, it, vi } from "vitest";
import { computeFrame, type FrameResult } from "../evaluate";
import { initialState, reducer } from "../state/editorState";
import { frameForExport } from "./frameForExport";

const input = initialState();
const shown = computeFrame(input);

describe("frameForExport", () => {
  it("reuses the shown result when nothing is pending, without evaluating again", () => {
    const compute = vi.fn();
    expect(frameForExport(input, shown, false, compute)).toBe(shown);
    expect(compute).not.toHaveBeenCalled();
  });

  it("returns a shown error as it is (nothing pending)", () => {
    const failed: FrameResult = { ok: false, error: "layer 1: nope" };
    const compute = vi.fn();
    expect(frameForExport(input, failed, false, compute)).toBe(failed);
    expect(compute).not.toHaveBeenCalled();
  });

  it("evaluates the current input when the shown result is stale", () => {
    const fresh: FrameResult = { ok: false, error: "fresh" };
    const compute = vi.fn(() => fresh);
    expect(frameForExport(input, shown, true, compute)).toBe(fresh);
    expect(compute).toHaveBeenCalledTimes(1);
    expect(compute).toHaveBeenCalledWith(input);
  });

  it("with the real evaluation, a pending edit exports the new grid, not the shown one", () => {
    const edited = reducer(reducer(input, { type: "setCols", text: "60" }), { type: "setRows", text: "60" });
    const r = frameForExport(edited, shown, true);
    expect(r.ok && [r.frame.grid.cols, r.frame.grid.rows]).toEqual([60, 60]);
    expect(shown.ok && shown.frame.grid.cols).toBe(20);
  });

  it("refuses a pending edit that is an error, instead of falling back to the last good image", () => {
    const broken = reducer(input, { type: "setFormula", index: 0, property: "size", text: "nope(" });
    const r = frameForExport(broken, shown, true);
    expect(r.ok).toBe(false);
  });
});
