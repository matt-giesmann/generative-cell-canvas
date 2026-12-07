import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AgentBridge } from "../bridge/useAgentBridge";
import { AgentBadge } from "./AgentBadge";

function fakeBridge(over: Partial<AgentBridge> = {}): AgentBridge {
  return {
    status: { phase: "connected" }, paused: false, canUndo: false, lastActivity: null,
    connect: vi.fn(), disconnect: vi.fn(), setPaused: vi.fn(), undo: vi.fn(),
    ...over,
  };
}

describe("AgentBadge", () => {
  it.each([[{ phase: "idle" }], [{ phase: "connecting" }], [{ phase: "closed", reason: "user" }]] as const)("renders nothing when %j", (status) => {
    const { container } = render(<AgentBadge bridge={fakeBridge({ status })} />);
    expect(container.textContent).toBe("");
  });

  it("shows 'Agent connected' with Pause and Disconnect", () => {
    render(<AgentBadge bridge={fakeBridge()} />);
    expect(screen.getByText("Agent connected")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Disconnect" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Undo agent changes" })).toBeNull();
  });

  it("when paused says so and offers Resume", async () => {
    const bridge = fakeBridge({ paused: true });
    const user = userEvent.setup();
    render(<AgentBadge bridge={bridge} />);
    expect(screen.getByText("Agent connected (paused)")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Resume" }));
    expect(bridge.setPaused).toHaveBeenCalledWith(false);
  });

  it("Pause toggles bridge.setPaused(true)", async () => {
    const bridge = fakeBridge();
    const user = userEvent.setup();
    render(<AgentBadge bridge={bridge} />);
    await user.click(screen.getByRole("button", { name: "Pause" }));
    expect(bridge.setPaused).toHaveBeenCalledWith(true);
  });

  it("Disconnect calls bridge.disconnect", async () => {
    const bridge = fakeBridge();
    const user = userEvent.setup();
    render(<AgentBadge bridge={bridge} />);
    await user.click(screen.getByRole("button", { name: "Disconnect" }));
    expect(bridge.disconnect).toHaveBeenCalledTimes(1);
  });

  it("offers 'Undo agent changes' only when it can, and calls bridge.undo", async () => {
    const bridge = fakeBridge({ canUndo: true });
    const user = userEvent.setup();
    render(<AgentBadge bridge={bridge} />);
    await user.click(screen.getByRole("button", { name: "Undo agent changes" }));
    expect(bridge.undo).toHaveBeenCalledTimes(1);
  });

  it("shows the last activity line", () => {
    render(<AgentBadge bridge={fakeBridge({ lastActivity: { summary: "The agent replaced the scene with a preset.", at: 1 } })} />);
    expect(screen.getByText("Last change: The agent replaced the scene with a preset.")).toBeTruthy();
  });

  it("is operable with the keyboard", async () => {
    const bridge = fakeBridge();
    const user = userEvent.setup();
    render(<AgentBadge bridge={bridge} />);
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Pause" }));
    await user.keyboard("{Enter}");
    expect(bridge.setPaused).toHaveBeenCalledWith(true);
    await user.tab();
    await user.keyboard(" ");
    expect(bridge.disconnect).toHaveBeenCalled();
  });

  it("has one polite live text and no role=status (the status bar owns that role)", () => {
    render(<AgentBadge bridge={fakeBridge()} />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(document.querySelectorAll("[aria-live='polite']")).toHaveLength(1);
    expect(document.querySelector("[aria-live='polite']")?.textContent).toBe("Agent connected");
  });
});
