import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { CanvasView } from "./CanvasView";
import { computeFrame } from "../evaluate";
import { initialState } from "../state/editorState";

const r = computeFrame(initialState());
if (!r.ok) throw new Error("fixture must be ok");
const frame = r.frame;
const classes = () => screen.getByLabelText("Generated image").classList;

describe("CanvasView preview mode", () => {
  it("fit stretches to the pane width", () => {
    render(<CanvasView frame={frame} mode="fit" />);
    expect(classes().contains("w-full")).toBe(true);
    expect(classes().contains("h-auto")).toBe(true);
  });
  it("sharp also fills the pane (the bitmap is bigger, the display is the pane)", () => {
    render(<CanvasView frame={frame} mode="sharp" />);
    expect(classes().contains("w-full")).toBe(true);
    expect(classes().contains("h-auto")).toBe(true);
  });
  it("fixed keeps today's max-w-full h-auto without stretching", () => {
    render(<CanvasView frame={frame} mode="fixed" />);
    expect(classes().contains("max-w-full")).toBe(true);
    expect(classes().contains("h-auto")).toBe(true);
    expect(classes().contains("w-full")).toBe(false);
  });
  it("defaults to fixed, so other callers are unchanged", () => {
    render(<CanvasView frame={frame} />);
    expect(classes().contains("max-w-full")).toBe(true);
  });
});
