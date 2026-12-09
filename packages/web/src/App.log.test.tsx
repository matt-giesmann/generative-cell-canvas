import { afterEach, describe, expect, it } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SHIPPED_PRESETS } from "@gcc/core";
import { App } from "./App";
import { createPresetStore } from "./storage/presetStore";
import { setFormulaText } from "./test/editors";
import { FakeSocket, WELCOME } from "./test/fakeSocket";
import { MemoryStorage } from "./test/memoryStorage";
import { openTab } from "./test/openTab";

const HASH = "#bridge=4321&token=tok_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123";
const SETTLE = 30;

afterEach(() => window.history.replaceState(null, "", "/"));

/** The entries in the Log panel, which stays mounted (hidden) while another tab is open. */
const logItems = () => Array.from(document.querySelectorAll("#options-panel-log ul[aria-label='Log entries'] > li"));

describe("the Log tab", () => {
  it("has a Log tab after Export", () => {
    render(<App agentEnabled={false} />);
    expect(within(screen.getByRole("tablist", { name: "Options" })).getAllByRole("tab").map((t) => t.textContent)).toEqual(["Setup", "Gen config", "Export", "Log"]);
  });

  it("records a formula edit as one entry from You after the settle, even though the tab was closed", async () => {
    render(<App agentEnabled={false} logSettleMs={SETTLE} store={createPresetStore(new MemoryStorage())} />);
    setFormulaText(screen.getByLabelText("size"), "7");
    setFormulaText(screen.getByLabelText("size"), "8");
    expect(logItems()).toHaveLength(0);
    await waitFor(() => expect(logItems()).toHaveLength(1));
    openTab("Log");
    const [item] = logItems();
    expect(item.textContent).toContain("You");
    expect(item.textContent).toContain("size");
    expect(screen.getByRole("tabpanel", { name: "Log" })).toBeTruthy();
  });

  it("shows an agent edit as Agent at once, and Clear empties the log", async () => {
    window.history.replaceState(null, "", "/" + HASH);
    const user = userEvent.setup();
    render(<App logSettleMs={SETTLE} bridgeSocket={FakeSocket.create} store={createPresetStore(new MemoryStorage())} />);
    openTab("Setup");
    await user.click(screen.getByRole("button", { name: "Connect" }));
    const socket = FakeSocket.last();
    act(() => {
      socket.open();
      socket.receive(WELCOME);
    });
    await screen.findByText("Agent connected");
    const preset = JSON.parse(JSON.stringify(SHIPPED_PRESETS[3]));
    act(() => socket.receive({ type: "request", id: "r1", method: "set_preset", params: { preset } }));
    await waitFor(() => expect(logItems()).toHaveLength(1));
    openTab("Log");
    expect(logItems()[0].textContent).toContain("Agent");
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(logItems()).toHaveLength(0);
    expect(screen.getByText("Changes appear here as you edit.")).toBeTruthy();
  });
});
