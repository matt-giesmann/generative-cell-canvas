import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PRESET_LIMITS } from "@gcc/core";
import { App } from "../App";
import { openTab, pickLayer } from "../test/openTab";

function setup() {
  render(<App logSettleMs={30} />);
  openTab("Gen config");
}
const add = () => fireEvent.click(screen.getByRole("button", { name: "Add polygon" }));
const nameField = () => screen.getByLabelText("Polygon name") as HTMLInputElement;
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const shapeSelect = () => screen.getByRole("combobox", { name: "Shape" }) as HTMLSelectElement;
const shapeOptions = () => within(shapeSelect()).getAllByRole("option").map((o) => o.textContent);
const polygonEl = () => screen.getByRole("group", { name: /point editor$/ }).querySelector("polygon")!;
const pointsAttr = () => polygonEl().getAttribute("points");
const rename = (name: string) => {
  fireEvent.change(nameField(), { target: { value: name } });
  fireEvent.keyDown(nameField(), { key: "Enter" });
};
const paste = (text: string) => {
  fireEvent.change(screen.getByLabelText("Paste SVG points"), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
};
const statusError = () => screen.queryAllByRole("alert").map((a) => a.textContent).join("|");

describe("polygons panel", () => {
  it("sits after the equations, starts empty with a hint and adds Polygon 1", () => {
    setup();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings.indexOf("Custom shapes")).toBe(headings.indexOf("Equations") + 1);
    expect(screen.getByText(/No polygons yet/)).toBeTruthy();
    expect(screen.queryByLabelText("Polygon name")).toBeNull();
    add();
    expect(nameField().value).toBe("Polygon 1");
    expect(screen.queryByText(/No polygons yet/)).toBeNull();
    expect(screen.getByRole("button", { name: "Point 1 (0, -1)" })).toBeTruthy();
  });

  it("selects among several polygons and removes the selected one", () => {
    setup();
    add(); add();
    expect(nameField().value).toBe("Polygon 2");
    fireEvent.change(screen.getByRole("combobox", { name: "Polygon" }), { target: { value: String((screen.getByRole("combobox", { name: "Polygon" }) as HTMLSelectElement).options[0].value) } });
    expect(nameField().value).toBe("Polygon 1");
    fireEvent.click(screen.getByRole("button", { name: "Remove polygon Polygon 1" }));
    expect(nameField().value).toBe("Polygon 2");
    fireEvent.click(screen.getByRole("button", { name: "Remove polygon Polygon 2" }));
    expect(screen.getByText(/No polygons yet/)).toBeTruthy();
  });

  it("disables Add at the limit and says so", () => {
    setup();
    for (let i = 0; i < PRESET_LIMITS.polygons; i++) add();
    expect((screen.getByRole("button", { name: "Add polygon" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("A scene can have at most 16 polygons.")).toBeTruthy();
  });

  it("renames on Enter and on blur, and Escape cancels", () => {
    setup();
    add();
    rename("  Arrow ");
    expect(nameField().value).toBe("Arrow");
    fireEvent.change(nameField(), { target: { value: "Kite" } });
    fireEvent.blur(nameField());
    expect(nameField().value).toBe("Kite");
    fireEvent.change(nameField(), { target: { value: "Zed" } });
    fireEvent.keyDown(nameField(), { key: "Escape" });
    expect(nameField().value).toBe("Kite");
  });

  it("shows an inline alert for an invalid name and keeps the old one", () => {
    setup();
    add(); add();
    fireEvent.change(nameField(), { target: { value: "Polygon 1" } });
    expect(screen.getByRole("alert").textContent).toBe("Another polygon is already named 'Polygon 1'");
    expect(nameField().getAttribute("aria-invalid")).toBe("true");
    fireEvent.keyDown(nameField(), { key: "Enter" });
    expect(nameField().value).toBe("Polygon 1");
    fireEvent.blur(nameField());
    expect(nameField().value).toBe("Polygon 2");
    fireEvent.change(nameField(), { target: { value: "" } });
    expect(screen.getByRole("alert").textContent).toBe("The name cannot be empty");
    fireEvent.change(nameField(), { target: { value: "x".repeat(41) } });
    expect(screen.getByRole("alert").textContent).toMatch(/too long/);
  });

  it("changes the fill rule", () => {
    setup();
    add();
    expect(polygonEl().getAttribute("fill-rule")).toBe("nonzero");
    fireEvent.change(screen.getByLabelText("Fill rule"), { target: { value: "evenodd" } });
    expect(polygonEl().getAttribute("fill-rule")).toBe("evenodd");
  });

  it("edits a coordinate in the table on blur and on Enter", () => {
    setup();
    add();
    fireEvent.change(field("Point 1 x"), { target: { value: "0.5" } });
    fireEvent.blur(field("Point 1 x"));
    expect(pointsAttr()).toBe("0.5,-1 0.866,0.5 -0.866,0.5");
    fireEvent.change(field("Point 2 y"), { target: { value: "-0.25" } });
    fireEvent.keyDown(field("Point 2 y"), { key: "Enter" });
    expect(pointsAttr()).toBe("0.5,-1 0.866,-0.25 -0.866,0.5");
  });

  it("rejects a bad coordinate with an inline message and keeps the old value", () => {
    setup();
    add();
    fireEvent.change(field("Point 1 x"), { target: { value: "abc" } });
    fireEvent.blur(field("Point 1 x"));
    expect(statusError()).toMatch(/Point 1 x: enter a number from -4 to 4/);
    expect(field("Point 1 x").value).toBe("0");
    fireEvent.change(field("Point 1 y"), { target: { value: "9" } });
    fireEvent.keyDown(field("Point 1 y"), { key: "Enter" });
    expect(statusError()).toMatch(/Point 1 y/);
    expect(field("Point 1 y").value).toBe("-1");
    expect(pointsAttr()).toBe("0,-1 0.866,0.5 -0.866,0.5");
    fireEvent.change(field("Point 1 x"), { target: { value: "0.2" } });
    fireEvent.blur(field("Point 1 x"));
    expect(statusError()).toBe("");
  });

  it("adds and removes points with the buttons, never below 3", () => {
    setup();
    add();
    fireEvent.click(screen.getByRole("button", { name: "Add point" }));
    expect(screen.getAllByLabelText(/^Point \d+ x$/)).toHaveLength(4);
    expect(pointsAttr()).toBe("0,-1 0.866,0.5 -0.866,0.5 -0.433,-0.25");
    fireEvent.click(screen.getByRole("button", { name: "Remove point 4" }));
    expect(screen.getAllByLabelText(/^Point \d+ x$/)).toHaveLength(3);
    expect((screen.getByRole("button", { name: "Remove point 1" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("applies pasted SVG points in both formats", () => {
    setup();
    add();
    paste("0,-1 1,1 -1,1 -1,-1");
    expect(pointsAttr()).toBe("0,-1 1,1 -1,1 -1,-1");
    expect((screen.getByLabelText("Paste SVG points") as HTMLTextAreaElement).value).toBe("");
    paste("0 0 1 0 1 1");
    expect(pointsAttr()).toBe("0,0 1,0 1,1");
  });

  it("shows an inline error for bad pasted text and leaves the points", () => {
    setup();
    add();
    paste("0,0 1,1");
    expect(screen.getByRole("alert").textContent).toMatch(/at least 3/);
    expect(pointsAttr()).toBe("0,-1 0.866,0.5 -0.866,0.5");
    paste("0,0 1,1 q,3");
    expect(screen.getByRole("alert").textContent).toBe("'q' is not a number");
    fireEvent.change(screen.getByLabelText("Paste SVG points"), { target: { value: "0,0" } });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("templates replace the points", () => {
    setup();
    add();
    fireEvent.click(screen.getByRole("button", { name: "Square" }));
    expect(screen.getAllByLabelText(/^Point \d+ x$/)).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "Star" }));
    expect(screen.getAllByLabelText(/^Point \d+ x$/)).toHaveLength(10);
    fireEvent.click(screen.getByRole("button", { name: "Hexagon" }));
    expect(screen.getAllByLabelText(/^Point \d+ x$/)).toHaveLength(6);
    fireEvent.click(screen.getByRole("button", { name: "Triangle" }));
    expect(screen.getAllByLabelText(/^Point \d+ x$/)).toHaveLength(3);
  });

  it("Center and Normalize", () => {
    setup();
    add();
    paste("0.5,0.5 0.9,0.5 0.9,0.9");
    fireEvent.click(screen.getByRole("button", { name: "Center" }));
    expect(pointsAttr()).toBe("-0.2,-0.2 0.2,-0.2 0.2,0.2");
    fireEvent.click(screen.getByRole("button", { name: "Normalize" }));
    const far = Math.max(...pointsAttr()!.split(" ").map((p) => Math.hypot(...(p.split(",").map(Number) as [number, number]))));
    expect(far).toBeCloseTo(1, 5);
  });

  it("says Unused, then Used by the layers that draw it", () => {
    setup();
    add();
    expect(screen.getByText("Unused")).toBeTruthy();
    fireEvent.change(shapeSelect(), { target: { value: "polygon:Polygon 1" } });
    expect(screen.getByText("Used by: layer 1")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add layer" }));
    fireEvent.click(screen.getByRole("button", { name: "Add layer" }));
    pickLayer(2);
    fireEvent.change(shapeSelect(), { target: { value: "polygon:Polygon 1" } });
    fireEvent.change(screen.getByLabelText("Layer name"), { target: { value: "Top" } });
    expect(screen.getByText('Used by: layer 1, layer "Top"')).toBeTruthy();
  });
});

describe("layer shape select with polygons", () => {
  it("hides the bare custom shape and hints at the Custom shapes panel when there are no polygons", () => {
    setup();
    expect(shapeOptions().some((o) => o === "custom" || o?.startsWith("Custom"))).toBe(false);
    expect(shapeOptions()).toContain("polygon");
    expect(screen.getByText("Add one in the Custom shapes panel to use a custom shape")).toBeTruthy();
    add();
    expect(screen.queryByText("Add one in the Custom shapes panel to use a custom shape")).toBeNull();
    expect(shapeOptions().at(-1)).toBe("Custom: Polygon 1");
    expect(shapeOptions().includes("custom")).toBe(false);
  });

  it("choosing a custom option sets the shape and polygon; choosing a built-in goes back", () => {
    setup();
    add();
    fireEvent.change(shapeSelect(), { target: { value: "polygon:Polygon 1" } });
    expect(shapeSelect().selectedOptions[0].textContent).toBe("Custom: Polygon 1");
    expect(statusError()).toBe("");
    fireEvent.change(shapeSelect(), { target: { value: "polygon" } });
    expect(shapeSelect().value).toBe("polygon");
  });

  it("renaming a polygon keeps the layer on it", () => {
    setup();
    add();
    fireEvent.change(shapeSelect(), { target: { value: "polygon:Polygon 1" } });
    rename("Arrow");
    expect(shapeSelect().selectedOptions[0].textContent).toBe("Custom: Arrow");
    expect(shapeOptions().some((o) => o?.includes("missing"))).toBe(false);
    expect(statusError()).toBe("");
  });

  it("removing a used polygon shows the missing option and the frame error", async () => {
    setup();
    add();
    fireEvent.change(shapeSelect(), { target: { value: "polygon:Polygon 1" } });
    fireEvent.click(screen.getByRole("button", { name: "Remove polygon Polygon 1" }));
    expect(shapeSelect().selectedOptions[0].textContent).toBe("Custom: Polygon 1 (missing)");
    await waitFor(() => expect(statusError()).toContain("Layer 1: unknown polygon 'Polygon 1'"));
  });
});

describe("path mode", () => {
  const modeButton = (name: "Points" | "Path") => screen.getByRole("button", { name }) as HTMLButtonElement;
  const pathField = () => screen.getByLabelText("Path data") as HTMLTextAreaElement;
  const previewPoints = () => screen.getByRole("img", { name: "Path preview" }).querySelector("polygon")!.getAttribute("points");
  const typePath = (text: string) => fireEvent.change(pathField(), { target: { value: text } });
  const starters = () => screen.getByRole("combobox", { name: "Starter shapes" }) as HTMLSelectElement;

  it("each entry has a Points | Path switch; Points is pressed for a points polygon", () => {
    setup();
    add();
    expect(modeButton("Points").getAttribute("aria-pressed")).toBe("true");
    expect(modeButton("Path").getAttribute("aria-pressed")).toBe("false");
    expect(screen.queryByLabelText("Path data")).toBeNull();
  });

  it("switching to Path shows the points as path data with a preview, hides the point tools", () => {
    setup();
    add();
    fireEvent.click(modeButton("Path"));
    expect(modeButton("Path").getAttribute("aria-pressed")).toBe("true");
    expect(pathField().value).toBe("M 0 -1 L 0.866 0.5 L -0.866 0.5 Z");
    expect(screen.getByRole("img", { name: "Path preview" })).toBeTruthy();
    expect(screen.queryByLabelText("Paste SVG points")).toBeNull();
    expect(screen.queryByLabelText("Point 1 x")).toBeNull();
  });

  it("a valid path updates the preview as you type", () => {
    setup();
    add();
    fireEvent.click(modeButton("Path"));
    typePath("M 0 0 H 10 V 10 H 0 Z");
    expect(previewPoints()).toBe("-1,-1 1,-1 1,1 -1,1");
    expect(statusError()).toBe("");
    expect(pathField().getAttribute("aria-invalid")).toBeNull();
  });

  it("an invalid path shows the error with its position, keeps the text and the last good preview", () => {
    setup();
    add();
    fireEvent.click(modeButton("Path"));
    typePath("M 0 0 H 10 V 10 H 0 Z");
    typePath("M 0 0 L 1 x");
    expect(statusError()).toMatch(/found .x. at character 11$/);
    expect(pathField().value).toBe("M 0 0 L 1 x");
    expect(pathField().getAttribute("aria-invalid")).toBe("true");
    expect(previewPoints()).toBe("-1,-1 1,-1 1,1 -1,1");
    typePath("M 0 0 H 10 V 10 H 0 Z");
    expect(statusError()).toBe("");
  });

  it("two outlines are refused with a message", () => {
    setup();
    add();
    fireEvent.click(modeButton("Path"));
    typePath("M 0 0 H 4 V 4 H 0 Z M 1 1 H 2 V 2 Z");
    expect(statusError()).toMatch(/Only one outline/);
  });

  it("Points -> Path -> Points keeps the flattened outline; back to Path restores the path you wrote", () => {
    setup();
    add();
    fireEvent.click(modeButton("Path"));
    const curve = "M 0 0 C 0 10 10 10 10 0 Z";
    typePath(curve);
    fireEvent.click(modeButton("Points"));
    expect(screen.queryByLabelText("Path data")).toBeNull();
    expect(screen.getAllByLabelText(/^Point \d+ x$/).length).toBeGreaterThan(3);
    fireEvent.click(modeButton("Path"));
    expect(pathField().value).toBe(curve);
  });

  it("editing the points after leaving Path mode does not bring the old path back", () => {
    setup();
    add();
    fireEvent.click(modeButton("Path"));
    typePath("M 0 0 C 0 10 10 10 10 0 Z");
    fireEvent.click(modeButton("Points"));
    fireEvent.change(field("Point 1 x"), { target: { value: "0.5" } });
    fireEvent.blur(field("Point 1 x"));
    fireEvent.click(modeButton("Path"));
    expect(pathField().value).toMatch(/^M 0\.5 /);
    expect(pathField().value).not.toContain("C");
  });

  it("an invalid draft is not stored: leaving Path mode uses the last valid path", () => {
    setup();
    add();
    fireEvent.click(modeButton("Path"));
    typePath("M 0 0 H 10 V 10 H 0 Z");
    typePath("M 0 0 H");
    fireEvent.click(modeButton("Points"));
    expect(pointsAttr()).toBe("-1,-1 1,-1 1,1 -1,1");
  });

  it("Starter shapes adds editable path entries with unique names", () => {
    setup();
    for (const [value, name] of [["Heart", "Heart"], ["Heart", "Heart 2"], ["Leaf", "Leaf"]] as const) {
      fireEvent.change(starters(), { target: { value } });
      expect(nameField().value).toBe(name);
      expect(modeButton("Path").getAttribute("aria-pressed")).toBe("true");
      expect(pathField().value).toMatch(/^M /);
      expect(starters().value).toBe("");
    }
    expect(within(starters()).getAllByRole("option").map((o) => o.textContent)).toEqual(["Starter shapes", "Leaf", "Heart", "Cross", "Drop"]);
    typePath("M 0 0 H 10 V 10 H 0 Z");
    expect(previewPoints()).toBe("-1,-1 1,-1 1,1 -1,1");
  });

  it("Starter shapes is disabled at the entry limit", () => {
    setup();
    for (let i = 0; i < PRESET_LIMITS.polygons; i++) add();
    expect(starters().disabled).toBe(true);
  });
});

describe("shape select groups", () => {
  it("groups Basic, Shapes and Custom, with option values unchanged", () => {
    setup();
    add();
    const groups = Array.from(shapeSelect().querySelectorAll("optgroup"));
    expect(groups.map((g) => g.label)).toEqual(["Basic", "Shapes", "Custom"]);
    const values = (g: Element) => Array.from(g.querySelectorAll("option")).map((o) => o.value);
    expect(values(groups[0])).toEqual(["polygon", "circle", "oval"]);
    expect(values(groups[1])).toEqual(["star", "roundrect", "ring"]);
    expect(values(groups[2])).toEqual(["polygon:Polygon 1"]);
  });

  it("omits the Custom group when there are no custom shapes", () => {
    setup();
    expect(Array.from(shapeSelect().querySelectorAll("optgroup")).map((g) => g.label)).toEqual(["Basic", "Shapes"]);
  });
});
