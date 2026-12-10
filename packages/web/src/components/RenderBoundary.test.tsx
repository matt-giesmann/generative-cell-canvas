import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { CanvasView } from "./CanvasView";
import { RenderBoundary } from "./RenderBoundary";
import { computeCanvasResult } from "../canvasJob";
import { initialState, reducer } from "../state/editorState";

afterEach(() => vi.restoreAllMocks());

const frameFor = (seed: number) => {
  const r = computeCanvasResult(reducer(initialState(), { type: "setSeed", seed }), 600);
  if (!r.ok) throw new Error("fixture must be ok");
  return r;
};

describe("RenderBoundary", () => {
  it("shows an alert instead of blanking the app when drawing throws, and recovers on a new frame", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const throwing = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      get fillStyle() { return ""; },
      set fillStyle(_v: string) {},
      fillRect() { throw new Error("boom"); },
    } as never);
    const a = frameFor(1);
    const { rerender } = render(<RenderBoundary resetKey={a}><CanvasView frame={a} /></RenderBoundary>);
    expect(screen.getByRole("alert").textContent).toBe("Could not draw the image: boom");
    expect(screen.queryByLabelText("Generated image")).toBeNull();

    throwing.mockRestore();
    const b = frameFor(2);
    rerender(<RenderBoundary resetKey={b}><CanvasView frame={b} /></RenderBoundary>);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByLabelText("Generated image")).toBeTruthy();
  });

  it("renders its children when nothing throws", () => {
    render(<RenderBoundary resetKey={1}><p>fine</p></RenderBoundary>);
    expect(screen.getByText("fine")).toBeTruthy();
  });
});
