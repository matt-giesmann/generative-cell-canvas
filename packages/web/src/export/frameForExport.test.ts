import { describe, expect, it, vi } from "vitest";
import { computeFrame, type FrameInput, type FrameResult } from "../evaluate";
import { initialState, reducer } from "../state/editorState";
import { frameForExport } from "./frameForExport";

const input = initialState();

describe("frameForExport", () => {
  it("evaluates the given input", () => {
    const fresh: FrameResult = { ok: false, error: "fresh" };
    const compute = vi.fn(() => fresh);
    expect(frameForExport(input, compute)).toBe(fresh);
    expect(compute).toHaveBeenCalledTimes(1);
    expect(compute).toHaveBeenCalledWith(input);
  });

  it("keeps one result: the same input object is not evaluated again, a new one is", () => {
    const compute = vi.fn((i: FrameInput) => computeFrame(i));
    const a = { ...input };
    const first = frameForExport(a, compute);
    expect(frameForExport(a, compute)).toBe(first);
    expect(compute).toHaveBeenCalledTimes(1);
    const b = { ...input };
    expect(frameForExport(b, compute)).not.toBe(first);
    expect(compute).toHaveBeenCalledTimes(2);
    frameForExport(a, compute); // the single entry now belongs to b
    expect(compute).toHaveBeenCalledTimes(3);
  });

  it("caches an error too, and does not mix results of different compute functions", () => {
    const failing = vi.fn(() => ({ ok: false, error: "x" }) as FrameResult);
    const a = { ...input };
    expect(frameForExport(a, failing)).toBe(frameForExport(a, failing));
    expect(failing).toHaveBeenCalledTimes(1);
    expect(frameForExport(a).ok).toBe(true);
  });

  it("with the real evaluation, an edited input exports the new grid", () => {
    const edited = reducer(reducer(input, { type: "setCols", text: "60" }), { type: "setRows", text: "60" });
    const r = frameForExport(edited);
    expect(r.ok && [r.frame.grid.cols, r.frame.grid.rows]).toEqual([60, 60]);
  });

  it("refuses an input that is an error, instead of falling back to a last good image", () => {
    const broken = reducer(input, { type: "setFormula", index: 0, property: "size", text: "nope(" });
    expect(frameForExport(broken).ok).toBe(false);
  });
});
