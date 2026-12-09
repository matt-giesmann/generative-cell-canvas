import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { LogEntry } from "../useChangeLog";
import { LogPanel } from "./LogPanel";

const at = (h: number, m: number, s: number) => new Date(2026, 0, 2, h, m, s).getTime();
const entry = (over: Partial<LogEntry> = {}): LogEntry => ({
  id: 1, at: at(9, 5, 7), source: "user", changes: [{ label: "Seed", before: "1", after: "2" }], ...over,
});

describe("LogPanel", () => {
  it("shows the heading and an empty state, with Clear disabled", () => {
    render(<LogPanel entries={[]} onClear={() => {}} />);
    expect(screen.getByRole("heading", { name: "Change log" })).toBeTruthy();
    expect(screen.getByText("Changes appear here as you edit.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Clear" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("lists entries newest first with time and source", () => {
    const entries = [
      entry({ id: 1, at: at(9, 5, 7), source: "user" }),
      entry({ id: 2, at: at(10, 0, 0), source: "agent" }),
      entry({ id: 3, at: at(11, 30, 45), source: "load" }),
      entry({ id: 4, at: at(12, 1, 2), source: "undo" }),
    ];
    render(<LogPanel entries={entries} onClear={() => {}} />);
    const items = Array.from(screen.getByRole("list", { name: "Log entries" }).children).map((li) => li.textContent ?? "");
    expect(items).toHaveLength(4);
    expect(items[0]).toContain("12:01:02");
    expect(items[0]).toContain("Undo");
    expect(items[1]).toContain("11:30:45");
    expect(items[1]).toContain("Preset or import");
    expect(items[2]).toContain("Agent");
    expect(items[3]).toContain("09:05:07");
    expect(items[3]).toContain("You");
  });

  it("summarises with the first change and 'and N more'", () => {
    const changes = [
      { label: "Seed", before: "1", after: "2" },
      { label: "Rows", before: "3", after: "4" },
      { label: "Columns", before: "5", after: "6" },
    ];
    render(<LogPanel entries={[entry({ changes })]} onClear={() => {}} />);
    const summary = document.querySelector("summary") as HTMLElement;
    expect(summary.textContent).toContain("Seed: 1 → 2");
    expect(summary.textContent).toContain("and 2 more");
  });

  it("lists every change in the details; note changes show just the label", async () => {
    const changes = [
      { label: "Seed", before: "1", after: "2" },
      { label: "Layer 3 added", before: "", after: "" },
      { label: "Slider a → b", before: "a", after: "b" },
    ];
    render(<LogPanel entries={[entry({ changes })]} onClear={() => {}} />);
    const details = document.querySelector("details") as HTMLElement;
    const lines = within(details).getAllByRole("listitem").map((li) => li.textContent);
    expect(lines).toEqual(["Seed: 1 → 2", "Layer 3 added", "Slider a → b"]);
  });

  it("shows the error text of an entry", () => {
    render(<LogPanel entries={[entry({ error: "Unexpected token" })]} onClear={() => {}} />);
    expect(screen.getByText("Unexpected token")).toBeTruthy();
  });

  it("Clear calls onClear", async () => {
    const onClear = vi.fn();
    render(<LogPanel entries={[entry()]} onClear={onClear} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Clear" }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });
});
