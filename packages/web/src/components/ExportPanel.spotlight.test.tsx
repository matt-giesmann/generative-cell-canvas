import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ExportPanel } from "./ExportPanel";
import { computeFrame } from "../evaluate";
import { scheduler } from "../export/scheduler";
import { readFileText } from "../files";
import { initialState, reducer, spotlightIndexes } from "../state/editorState";
import { MemoryStorage } from "../test/memoryStorage";

let blobs: Blob[];
beforeEach(() => {
  blobs = [];
  URL.createObjectURL = vi.fn((b: Blob) => { blobs.push(b); return "blob:test"; });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  vi.spyOn(scheduler, "nextPaint").mockResolvedValue();
});
afterEach(() => vi.restoreAllMocks());

describe("export panel with a spotlight on the canvas", () => {
  it("exports every non-hidden layer, not just the spotlighted ones", async () => {
    let s = reducer(initialState(), { type: "setLayerHidden", index: 1, hidden: true });
    s = reducer(s, { type: "addLayer" }); // layers 1, 2 (hidden), 3
    s = reducer(s, { type: "toggleSpotlight", index: 0 });
    const input = { ...s };
    const shown = computeFrame(s, 600, spotlightIndexes(s));
    expect(shown.ok && shown.frame.scene.layers.map((l) => l.drawn)).toEqual([true, false, false]);
    render(<ExportPanel input={input} result={shown} pending={false} name="" storage={new MemoryStorage()} />);
    await userEvent.setup().click(within(screen.getByRole("region", { name: "Export image" })).getByRole("button", { name: "Export SVG" }));
    await waitFor(() => expect(blobs).toHaveLength(1));
    const text = await readFileText(blobs[0]);
    expect(text).toContain('data-layer="1"');
    expect(text).not.toContain('data-layer="2"');
    expect(text).toContain('data-layer="3"');
  });
});
