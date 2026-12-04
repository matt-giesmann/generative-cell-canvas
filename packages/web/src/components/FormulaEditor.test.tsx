import { StrictMode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { PRESET_LIMITS } from "@gcc/core";
import { describe, expect, it, vi } from "vitest";
import { completionStatus, startCompletion } from "@codemirror/autocomplete";
import { undo } from "@codemirror/commands";
import { forEachDiagnostic } from "@codemirror/lint";
import { runScopeHandlers } from "@codemirror/view";
import { FormulaEditor } from "./FormulaEditor";
import { formulaText, placeholderOf, setFormulaText, viewOf } from "../test/editors";

const ctx = { hex: false, sliders: ["k1"] };

function setup(over: Partial<React.ComponentProps<typeof FormulaEditor>> = {}) {
  const onChange = vi.fn();
  const props = { id: "f1", label: "size", value: "0.5", placeholder: "0.5", context: ctx, onChange, ...over };
  const view = render(<FormulaEditor {...props} />);
  return { onChange, props, ...view, box: () => screen.getByRole("textbox", { name: "size" }) };
}

const diagnostics = (box: Element) => {
  const out: { from: number; to: number; message: string }[] = [];
  forEachDiagnostic(viewOf(box).state, (d, from, to) => out.push({ from, to, message: d.message }));
  return out;
};

describe("FormulaEditor", () => {
  it("shows the value in a labelled single-line textbox", () => {
    const { box } = setup({ value: "sin(x)", describedBy: "help-1" });
    expect(formulaText(box())).toBe("sin(x)");
    expect(box().getAttribute("aria-multiline")).toBe("false");
    expect(box().getAttribute("aria-describedby")).toBe("help-1");
    expect(box().id).toBe("f1");
  });

  it("shows the default as a placeholder only while empty", () => {
    const { box } = setup({ value: "", placeholder: "200" });
    expect(placeholderOf(box())).toBe("200");
  });

  it("calls onChange when the user edits, but not for value changes from outside", () => {
    const { box, onChange, rerender, props } = setup();
    setFormulaText(box(), "0.7");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("0.7");
    rerender(<FormulaEditor {...props} value="0.9" />);
    expect(formulaText(box())).toBe("0.9");
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("keeps the text on one line", () => {
    const { box } = setup();
    setFormulaText(box(), "1 +\n2");
    expect(formulaText(box())).toBe("1 + 2");
  });

  it("truncates a paste that would pass the formula length limit, and refuses more once full", () => {
    const { box, onChange } = setup({ value: "" });
    const view = viewOf(box());
    act(() => { view.dispatch({ changes: { from: 0, insert: "a".repeat(PRESET_LIMITS.formulaLength + 50) }, userEvent: "input.paste" }); });
    expect(formulaText(box())).toBe("a".repeat(PRESET_LIMITS.formulaLength));
    expect(onChange).toHaveBeenLastCalledWith("a".repeat(PRESET_LIMITS.formulaLength));
    act(() => { view.dispatch({ changes: { from: 0, insert: "b" }, userEvent: "input.type" }); });
    expect(formulaText(box())).toBe("a".repeat(PRESET_LIMITS.formulaLength));
    act(() => { view.dispatch({ changes: { from: 0, to: 1 }, userEvent: "delete.backward" }); });
    expect(formulaText(box())).toHaveLength(PRESET_LIMITS.formulaLength - 1);
  });

  it("does not shorten text that arrives from outside", () => {
    const long = "a".repeat(PRESET_LIMITS.formulaLength + 10);
    const { box } = setup({ value: long });
    expect(formulaText(box())).toBe(long);
  });

  it("swallows Enter, Shift-Enter and Mod-Enter through the keymap", () => {
    const { box, onChange } = setup({ value: "1 + 2" });
    const view = viewOf(box());
    for (const init of [{ key: "Enter" }, { key: "Enter", shiftKey: true }, { key: "Enter", ctrlKey: true }]) {
      expect(runScopeHandlers(view, new KeyboardEvent("keydown", init), "editor")).toBe(true);
      expect(formulaText(box())).toBe("1 + 2");
    }
    expect(onChange).not.toHaveBeenCalled();
  });

  it("Enter accepts an open completion instead of being swallowed", () => {
    const { box, onChange } = setup({ value: "si" });
    const view = viewOf(box());
    view.dispatch({ selection: { anchor: 2 } });
    startCompletion(view);
    // The completion source is async; wait for the popup to open.
    return vi.waitFor(() => expect(completionStatus(view.state)).toBe("active")).then(async () => {
      // CodeMirror ignores accepts in the first 75ms after the popup opens (accidental Enter protection).
      await new Promise((r) => setTimeout(r, 120));
      expect(runScopeHandlers(view, new KeyboardEvent("keydown", { key: "Enter" }), "editor")).toBe(true);
      expect(formulaText(box())).not.toBe("si");
      expect(formulaText(box()).startsWith("si")).toBe(true);
      expect(onChange).toHaveBeenCalledTimes(1);
    });
  });

  it("keeps outside value changes out of the undo history", () => {
    const { box, onChange, rerender, props } = setup({ value: "0.5" });
    rerender(<FormulaEditor {...props} value="0.9" />);
    expect(formulaText(box())).toBe("0.9");
    undo(viewOf(box()));
    expect(formulaText(box())).toBe("0.9");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("still undoes the user's own edit", () => {
    const { box, onChange } = setup({ value: "0.5" });
    setFormulaText(box(), "0.7");
    undo(viewOf(box()));
    expect(formulaText(box())).toBe("0.5");
    expect(onChange).toHaveBeenLastCalledWith("0.5");
  });

  it("normalises line breaks in the initial value without echoing", () => {
    const { box, onChange } = setup({ value: "a\nb" });
    expect(viewOf(box()).state.doc.lines).toBe(1);
    expect(formulaText(box())).toBe("a b");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("toggles disabled after mount", () => {
    const { box, rerender, props } = setup();
    expect(box().getAttribute("contenteditable")).toBe("true");
    rerender(<FormulaEditor {...props} disabled />);
    expect(box().getAttribute("aria-disabled")).toBe("true");
    expect(box().getAttribute("contenteditable")).toBe("false");
    rerender(<FormulaEditor {...props} />);
    expect(box().getAttribute("aria-disabled")).toBeNull();
    expect(box().getAttribute("contenteditable")).toBe("true");
  });

  it("highlights hex-only variables only on hex grids", () => {
    const { container, rerender, props } = setup({ value: "q + s" });
    expect(container.querySelector(".cm-fx-variable")).toBeNull();
    rerender(<FormulaEditor {...props} value="q + s" context={{ hex: true, sliders: [] }} />);
    expect(container.querySelector(".cm-fx-variable")?.textContent).toBe("q");
  });

  it("marks the invalid editor and shows the error range as a diagnostic", () => {
    const { box, rerender, props } = setup({ value: "1 + nope" });
    rerender(<FormulaEditor {...props} value="1 + nope" invalid diagnostic={{ message: "Unknown variable 'nope'", start: 4, end: 8 }} />);
    expect(box().getAttribute("aria-invalid")).toBe("true");
    expect(diagnostics(box())).toEqual([{ from: 4, to: 8, message: "Unknown variable 'nope'" }]);
    rerender(<FormulaEditor {...props} value="1 + nope" />);
    expect(box().getAttribute("aria-invalid")).toBeNull();
    expect(diagnostics(box())).toEqual([]);
  });

  it("widens a zero-width error to one character and keeps it inside the text", () => {
    const { box } = setup({ value: "1 +", diagnostic: { message: "Unexpected end", start: 3, end: 3 }, invalid: true });
    const [d] = diagnostics(box());
    expect(d.from).toBe(2);
    expect(d.to).toBe(3);
  });

  it("widens a zero-width error in the middle forward by one character", () => {
    const { box } = setup({ value: "1 + 2", diagnostic: { message: "m", start: 1, end: 1 }, invalid: true });
    expect(diagnostics(box())).toEqual([{ from: 1, to: 2, message: "m" }]);
  });

  it("clamps an error range that starts past its end or beyond the text", () => {
    const { box, rerender, props } = setup({ value: "1 +", diagnostic: { message: "m", start: 2, end: 1 }, invalid: true });
    expect(diagnostics(box())).toEqual([{ from: 2, to: 3, message: "m" }]);
    rerender(<FormulaEditor {...props} value="1 +" invalid diagnostic={{ message: "m", start: 10, end: 20 }} />);
    expect(diagnostics(box())).toEqual([{ from: 2, to: 3, message: "m" }]);
  });

  it("shows no diagnostic for an empty document", () => {
    const { box } = setup({ value: "", diagnostic: { message: "m", start: 0, end: 0 }, invalid: true });
    expect(diagnostics(box())).toEqual([]);
  });

  it("can be disabled", () => {
    const { box } = setup({ disabled: true });
    expect(box().getAttribute("aria-disabled")).toBe("true");
    expect(box().getAttribute("contenteditable")).toBe("false");
  });

  it("highlights known names", () => {
    const { container } = setup({ value: "sin(x) * k1" });
    expect(container.querySelector(".cm-fx-function")?.textContent).toBe("sin");
    expect(container.querySelector(".cm-fx-slider")?.textContent).toBe("k1");
  });

  it("rebuilds highlighting when the context changes", () => {
    const { container, rerender, props } = setup({ value: "k1" });
    expect(container.querySelector(".cm-fx-slider")).not.toBeNull();
    rerender(<FormulaEditor {...props} value="k1" context={{ hex: false, sliders: [] }} />);
    expect(container.querySelector(".cm-fx-slider")).toBeNull();
  });

  it("destroys the view on unmount", () => {
    const { box, unmount } = setup();
    const view = viewOf(box());
    const spy = vi.spyOn(view, "destroy");
    unmount();
    expect(spy).toHaveBeenCalled();
  });

  it("does not echo a value from outside that contains a newline", () => {
    const { box, onChange, rerender, props } = setup();
    rerender(<FormulaEditor {...props} value={"1 +\n2"} />);
    expect(formulaText(box())).toBe("1 + 2");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps the caret and focus when the parent echoes the typed value back", () => {
    const { box, onChange, rerender, props } = setup({ value: "12" });
    const view = viewOf(box());
    view.focus();
    view.dispatch({ selection: { anchor: 1 } });
    // The user types "x" in the middle; the parent stores it and passes it back as the new value.
    view.dispatch({ changes: { from: 1, insert: "x" }, selection: { anchor: 2 }, userEvent: "input.type" });
    expect(onChange).toHaveBeenLastCalledWith("1x2");
    rerender(<FormulaEditor {...props} value="1x2" onChange={onChange} />);
    expect(viewOf(box())).toBe(view);
    expect(view.state.selection.main.head).toBe(2);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(box());
  });

  it("works under StrictMode: one live view, current text, no echo, destroyed on unmount", () => {
    const onChange = vi.fn();
    const props = { id: "f1", label: "size", value: "0.5", placeholder: "0.5", context: ctx, onChange };
    const { container, rerender, unmount } = render(
      <StrictMode>
        <FormulaEditor {...props} />
      </StrictMode>,
    );
    expect(container.querySelectorAll(".cm-editor")).toHaveLength(1);
    const box = screen.getByRole("textbox", { name: "size" });
    expect(formulaText(box)).toBe("0.5");
    rerender(
      <StrictMode>
        <FormulaEditor {...props} value="0.9" invalid diagnostic={{ message: "bad", start: 0, end: 1 }} />
      </StrictMode>,
    );
    expect(formulaText(box)).toBe("0.9");
    expect(box.getAttribute("aria-invalid")).toBe("true");
    expect(diagnostics(box)).toHaveLength(1);
    expect(onChange).not.toHaveBeenCalled();
    setFormulaText(box, "1");
    expect(onChange).toHaveBeenCalledTimes(1);
    const spy = vi.spyOn(viewOf(box), "destroy");
    unmount();
    expect(spy).toHaveBeenCalled();
    expect(container.querySelectorAll(".cm-editor")).toHaveLength(0);
  });
});
