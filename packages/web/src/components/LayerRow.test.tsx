import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PRESET_LIMITS } from "@gcc/core";
import { initialState, type EditorState } from "../state/editorState";
import { LayerRow } from "./LayerRow";
import { layerOptions, layerSelect } from "../test/openTab";

const layer = (id: number, shape: string, name?: string, hidden?: boolean) => ({ id, shape, formulas: {}, ...(name ? { name } : {}), ...(hidden ? { hidden } : {}) });
const stateOf = (layers: ReturnType<typeof layer>[], selected = 0, spotlight: number[] = []): EditorState => ({ ...initialState(), layers, selected, spotlight });
const show = (state: EditorState, errorLayerIndex?: number) => {
  const dispatch = vi.fn();
  render(<LayerRow state={state} dispatch={dispatch} errorLayerIndex={errorLayerIndex} />);
  return dispatch;
};
const btn = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

describe("LayerRow", () => {
  const three = () => stateOf([layer(1, "polygon", "Background"), layer(2, "circle"), layer(3, "polygon")], 1);

  it("has a native select named Layer with numbered options, names, and Layer N for unnamed layers", () => {
    show(three());
    expect(layerSelect().tagName).toBe("SELECT");
    expect(layerOptions().map((o) => o.textContent)).toEqual(["1. Background (polygon)", "2. Layer 2 (circle)", "3. Layer 3 (polygon)"]);
    expect(layerSelect().selectedIndex).toBe(1);
  });

  it("shows a visible count of the selected layer", () => {
    show(three());
    expect(screen.getByText("2 / 3")).toBeTruthy();
  });

  it("selects a layer when the dropdown changes", async () => {
    const dispatch = show(three());
    await userEvent.setup().selectOptions(layerSelect(), "3. Layer 3 (polygon)");
    expect(dispatch).toHaveBeenCalledWith({ type: "selectLayer", index: 2 });
  });

  it("marks the layer with an error in its option text, wherever the selection is, and notes it on the select only when selected", () => {
    show(three(), 2);
    expect(layerOptions().map((o) => o.textContent)).toEqual(["1. Background (polygon)", "2. Layer 2 (circle)", "3. Layer 3 (polygon) ⚠"]);
    expect(layerSelect().getAttribute("aria-describedby")).toBeNull();
  });

  it("describes the select with an error note when the selected layer has the error", () => {
    show(three(), 1);
    const id = layerSelect().getAttribute("aria-describedby");
    expect(id).toBeTruthy();
    expect(document.getElementById(id!)?.textContent).toMatch(/formula error/);
  });

  it("has six icon buttons with title and aria-label, and aria-hidden icons", () => {
    show(three());
    for (const name of ["Add layer", "Remove layer", "Move layer up", "Move layer down", "Hide layer", "Spotlight layer"]) {
      const b = btn(name);
      expect(b.getAttribute("title")).toBe(name);
      expect(b.getAttribute("aria-label")).toBe(name);
      expect(b.textContent).toBe("");
      expect(b.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    }
  });

  it("dispatches add, remove and move for the selected layer (up is earlier)", async () => {
    const user = userEvent.setup();
    const dispatch = show(three());
    await user.click(btn("Add layer"));
    await user.click(btn("Remove layer"));
    await user.click(btn("Move layer up"));
    await user.click(btn("Move layer down"));
    expect(dispatch.mock.calls.map((c) => c[0])).toEqual([
      { type: "addLayer" },
      { type: "removeLayer", index: 1 },
      { type: "moveLayer", index: 1, delta: -1 },
      { type: "moveLayer", index: 1, delta: 1 },
    ]);
  });

  it("disables move up on the first layer and move down on the last", () => {
    show(stateOf([layer(1, "polygon"), layer(2, "circle")], 0));
    expect(btn("Move layer up").disabled).toBe(true);
    expect(btn("Move layer down").disabled).toBe(false);
  });

  it("disables move down on the last layer", () => {
    show(stateOf([layer(1, "polygon"), layer(2, "circle")], 1));
    expect(btn("Move layer up").disabled).toBe(false);
    expect(btn("Move layer down").disabled).toBe(true);
  });

  it("with no layers: dropdown empty, count 0 / 0, remove and move disabled, add enabled", () => {
    show(stateOf([], 0));
    expect(layerOptions()).toHaveLength(0);
    expect(screen.getByText("0 / 0")).toBeTruthy();
    expect(btn("Remove layer").disabled).toBe(true);
    expect(btn("Move layer up").disabled).toBe(true);
    expect(btn("Move layer down").disabled).toBe(true);
    expect(btn("Add layer").disabled).toBe(false);
    expect(btn("Hide layer").disabled).toBe(true);
    expect(btn("Spotlight layer").disabled).toBe(true);
  });

  it("at the layer limit disables Add layer and explains why, linked with aria-describedby", () => {
    show(stateOf(Array.from({ length: PRESET_LIMITS.layers }, (_, i) => layer(i + 1, "polygon"))));
    const add = btn("Add layer");
    expect(add.disabled).toBe(true);
    const note = screen.getByText(/at most 32 layers/);
    expect(add.getAttribute("aria-describedby")).toBe(note.id);
  });

  it("does not describe Add layer below the limit", () => {
    show(three());
    expect(btn("Add layer").getAttribute("aria-describedby")).toBeNull();
    expect(screen.queryByText(/at most/)).toBeNull();
  });

  it("keeps the explanatory line", () => {
    show(three());
    expect(screen.getByText("Layers are drawn in order; later layers are on top.")).toBeTruthy();
  });

  it("puts the select, count and six buttons on one flex row", () => {
    show(three());
    const row = layerSelect().parentElement!;
    expect(row.className).toMatch(/\bflex\b/);
    expect(layerSelect().className).toMatch(/flex-1/);
    expect(within(row).getAllByRole("button")).toHaveLength(6);
    for (const b of within(row).getAllByRole("button")) expect(b.className).toMatch(/shrink-0/);
    expect(within(row).getByText("2 / 3")).toBeTruthy();
  });

  it("wraps the buttons under the select, instead of overflowing the pane, when the pane is very narrow", () => {
    show(three());
    const row = layerSelect().parentElement!;
    expect(row.className).toMatch(/flex-wrap/);
    expect(layerSelect().className).toMatch(/min-w-\[5rem\]/);
  });

  describe("hide and spotlight", () => {
    it("puts the eye and spotlight buttons after the move buttons", () => {
      show(three());
      const names = within(layerSelect().parentElement!).getAllByRole("button").map((b) => b.getAttribute("aria-label"));
      expect(names).toEqual(["Add layer", "Remove layer", "Move layer up", "Move layer down", "Hide layer", "Spotlight layer"]);
    });

    it("hides the selected visible layer, with aria-pressed false", () => {
      const dispatch = show(three());
      expect(btn("Hide layer").getAttribute("aria-pressed")).toBe("false");
      fireEvent.click(btn("Hide layer"));
      expect(dispatch).toHaveBeenCalledWith({ type: "setLayerHidden", index: 1, hidden: true });
    });

    it("shows the selected hidden layer, with aria-pressed true and matching title", () => {
      const dispatch = show(stateOf([layer(1, "polygon"), layer(2, "circle", undefined, true)], 1));
      const b = btn("Show layer");
      expect(b.getAttribute("aria-pressed")).toBe("true");
      expect(b.getAttribute("title")).toBe("Show layer");
      expect(b.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
      fireEvent.click(b);
      expect(dispatch).toHaveBeenCalledWith({ type: "setLayerHidden", index: 1, hidden: false });
    });

    it("toggles the spotlight of the selected layer", () => {
      const dispatch = show(three());
      expect(btn("Spotlight layer").getAttribute("aria-pressed")).toBe("false");
      fireEvent.click(btn("Spotlight layer"));
      expect(dispatch).toHaveBeenCalledWith({ type: "toggleSpotlight", index: 1 });
    });

    it("shows Remove spotlight, pressed, when the selected layer is spotlit", () => {
      show(stateOf([layer(1, "polygon"), layer(2, "circle")], 1, [2]));
      const b = btn("Remove spotlight");
      expect(b.getAttribute("aria-pressed")).toBe("true");
      expect(b.getAttribute("title")).toBe("Remove spotlight");
    });

    it("keeps Spotlight layer unpressed when only another layer is spotlit", () => {
      show(stateOf([layer(1, "polygon"), layer(2, "circle")], 1, [1]));
      expect(btn("Spotlight layer").getAttribute("aria-pressed")).toBe("false");
    });

    it("marks hidden and spotlit layers in the option text, after the error marker, in a stable order", () => {
      show(stateOf([layer(1, "polygon", "A", true), layer(2, "circle", undefined, true), layer(3, "polygon"), layer(4, "polygon")], 0, [2, 3]), 1);
      expect(layerOptions().map((o) => o.textContent)).toEqual([
        "1. A (polygon) ⊘ hidden",
        "2. Layer 2 (circle) ⚠ ⊘ hidden ★ spotlight",
        "3. Layer 3 (polygon) ★ spotlight",
        "4. Layer 4 (polygon)",
      ]);
    });
  });
});
