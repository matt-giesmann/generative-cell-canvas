import { useState } from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PolygonCanvas } from "./PolygonCanvas";
import type { Pt } from "../state/polygonTools";

const START: Pt[] = [[0, -1], [1, 1], [-1, 1]];
// The box is 250 px square at (100, 50): polygon (x, y) is at client (225 + 100 x, 175 + 100 y).
const px = (x: number, y: number) => ({ clientX: 225 + 100 * x, clientY: 175 + 100 * y, pointerId: 1, button: 0 });

function setup(initial: Pt[] = START, fillRule: "nonzero" | "evenodd" = "nonzero") {
  const seen: Pt[][] = [];
  function Host() {
    const [pts, setPts] = useState(initial);
    return <PolygonCanvas name="Tri" points={pts} fillRule={fillRule} onChange={(p) => { seen.push(p); setPts(p); }} />;
  }
  render(<Host />);
  const svg = screen.getByRole("group", { name: "Tri point editor" });
  svg.getBoundingClientRect = () => ({ left: 100, top: 50, width: 250, height: 250, right: 350, bottom: 300, x: 100, y: 50, toJSON: () => ({}) });
  return { svg: svg as unknown as SVGSVGElement, seen, handle: (n: number) => screen.getByRole("button", { name: new RegExp(`^Point ${n} `) }) };
}

describe("PolygonCanvas", () => {
  it("draws the polygon with its fill rule and one labelled focusable handle per point", () => {
    const { svg, handle } = setup(START, "evenodd");
    const poly = svg.querySelector("polygon")!;
    expect(poly.getAttribute("fill-rule")).toBe("evenodd");
    expect(poly.getAttribute("points")).toBe("0,-1 1,1 -1,1");
    expect(screen.getAllByRole("button")).toHaveLength(3);
    expect(handle(3).getAttribute("aria-label")).toBe("Point 3 (-1, 1)");
    expect(handle(1).getAttribute("tabindex")).toBe("0");
  });

  it("inserts a point at the pointer after the nearest edge", () => {
    const { svg, seen } = setup();
    fireEvent.pointerDown(svg, px(1.1, 0));
    fireEvent.pointerUp(svg, px(1.1, 0));
    expect(seen.at(-1)).toEqual([[0, -1], [1.1, 0], [1, 1], [-1, 1]]);
    expect(screen.getByRole("status").textContent).toBe("Point 2 added");
  });

  it("drags a point continuously and stops on pointer up", () => {
    const { svg, seen, handle } = setup();
    fireEvent.pointerDown(handle(2), px(1, 1));
    fireEvent.pointerMove(svg, px(0.5, 0.5));
    fireEvent.pointerMove(svg, px(0.4, 0.3));
    fireEvent.pointerUp(svg, px(0.4, 0.3));
    fireEvent.pointerMove(svg, px(0, 0));
    expect(seen).toEqual([[[0, -1], [0.5, 0.5], [-1, 1]], [[0, -1], [0.4, 0.3], [-1, 1]]]);
    expect(seen).toHaveLength(2);
  });

  it("does not insert when pressing on a point and keeps points inside the view when dragging far", () => {
    const { svg, seen, handle } = setup();
    fireEvent.pointerDown(handle(1), px(0, -1));
    expect(seen).toHaveLength(0);
    fireEvent.pointerMove(svg, px(5, -5));
    expect(seen.at(-1)![0]).toEqual([1.25, -1.25]);
  });

  it("snaps drags and inserts to the 0.1 grid when Snap to grid is on", () => {
    const { svg, seen, handle } = setup();
    fireEvent.click(screen.getByRole("checkbox", { name: "Snap to grid" }));
    fireEvent.pointerDown(handle(2), px(1, 1));
    fireEvent.pointerMove(svg, px(0.43, 0.26));
    fireEvent.pointerUp(svg, px(0.43, 0.26));
    expect(seen.at(-1)![1]).toEqual([0.4, 0.3]);
    fireEvent.pointerDown(svg, px(-1.04, 0.52));
    expect(seen.at(-1)).toContainEqual([-1, 0.5]);
  });

  it("removes a focused point with Delete or Backspace and by double-click, never below 3", () => {
    const { seen, handle } = setup([[0, -1], [1, 0], [1, 1], [-1, 1]]);
    fireEvent.keyDown(handle(2), { key: "Delete" });
    expect(seen.at(-1)).toEqual([[0, -1], [1, 1], [-1, 1]]);
    expect(screen.getByRole("status").textContent).toBe("Point 2 removed");
    fireEvent.keyDown(handle(1), { key: "Backspace" });
    fireEvent.doubleClick(handle(1));
    expect(seen).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toMatch(/at least 3 points/);
  });

  it("removes a point on double-click", () => {
    const { seen, handle } = setup([[0, -1], [1, 0], [1, 1], [-1, 1]]);
    fireEvent.doubleClick(handle(4));
    expect(seen.at(-1)).toEqual([[0, -1], [1, 0], [1, 1]]);
  });

  it("removes a point on a double-click that reaches the svg (the pointer capture retargets it)", () => {
    const { svg, seen } = setup([[0, -1], [1, 0], [1, 1], [-1, 1]]);
    fireEvent.doubleClick(svg, px(1, 0));
    expect(seen.at(-1)).toEqual([[0, -1], [1, 1], [-1, 1]]);
    seen.length = 0;
    fireEvent.doubleClick(svg, px(-0.5, -0.5)); // empty space: nothing
    expect(seen).toHaveLength(0);
  });

  it("moves focus to a neighbouring point after a removal", () => {
    const { handle } = setup([[0, -1], [1, 0], [1, 1], [-1, 1]]);
    handle(4).focus();
    fireEvent.keyDown(handle(4), { key: "Delete" });
    expect(document.activeElement).toBe(handle(3));
  });

  it("nudges a focused point with the arrow keys by 0.02, or 0.1 with Shift", () => {
    const { seen, handle } = setup();
    fireEvent.keyDown(handle(1), { key: "ArrowRight" });
    expect(seen.at(-1)![0]).toEqual([0.02, -1]);
    fireEvent.keyDown(handle(1), { key: "ArrowDown", shiftKey: true });
    expect(seen.at(-1)![0]).toEqual([0.02, -0.9]);
    fireEvent.keyDown(handle(1), { key: "ArrowLeft" });
    fireEvent.keyDown(handle(1), { key: "ArrowLeft" });
    expect(seen.at(-1)![0]).toEqual([-0.02, -0.9]);
  });

  it("ignores other keys and secondary buttons", () => {
    const { svg, seen, handle } = setup();
    fireEvent.keyDown(handle(1), { key: "a" });
    fireEvent.pointerDown(svg, { ...px(0.5, 0), button: 2 });
    expect(seen).toHaveLength(0);
  });

  it("stops inserting at 256 points with a message", () => {
    const many: Pt[] = Array.from({ length: 256 }, (_, i) => [Math.cos(i), Math.sin(i)]);
    const { svg, seen } = setup(many);
    fireEvent.pointerDown(svg, px(0, 0));
    expect(seen).toHaveLength(0);
    expect(screen.getByRole("status").textContent).toMatch(/at most 256/);
  });
});
