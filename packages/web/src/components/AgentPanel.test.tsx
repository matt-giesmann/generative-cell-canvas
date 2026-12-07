import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { buildLink, parseLink } from "@gcc/bridge";
import type { AgentBridge } from "../bridge/useAgentBridge";
import type { ClientState } from "../bridge/client";
import { AgentPanel } from "./AgentPanel";

const TOKEN = "tok_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123";
const LINK = buildLink("http://localhost:5173", 4321, TOKEN);

function fakeBridge(status: ClientState = { phase: "idle" }): AgentBridge {
  return {
    status, paused: false, canUndo: false, lastActivity: null,
    connect: vi.fn(), disconnect: vi.fn(), setPaused: vi.fn(), undo: vi.fn(),
  };
}
const ready = (link = LINK) => {
  const parsed = parseLink(link);
  if (!parsed.ok) throw new Error("test link");
  return parsed;
};
const connectButton = () => screen.getByRole("button", { name: "Connect" }) as HTMLButtonElement;

describe("AgentPanel", () => {
  it("has the heading, the explanation, and a labelled link field", () => {
    render(<AgentPanel bridge={fakeBridge()} initialLink={null} />);
    expect(screen.getByRole("heading", { name: "Agent link" })).toBeTruthy();
    expect(
      screen.getByText("An agent can read this scene, take pictures of it and change it while you watch. You can pause, disconnect and undo at any time. Nothing connects until you press Connect.")
    ).toBeTruthy();
    expect(screen.getByLabelText("Link from the agent")).toBeTruthy();
  });

  it("masks the pasted link: the token is never shown in a readable field", () => {
    render(<AgentPanel bridge={fakeBridge()} initialLink={null} />);
    expect((screen.getByLabelText("Link from the agent") as HTMLInputElement).type).toBe("password");
  });

  it("keeps Connect disabled until a link is known", () => {
    render(<AgentPanel bridge={fakeBridge()} initialLink={null} />);
    expect(connectButton().disabled).toBe(true);
  });

  it.each([["the full URL", LINK], ["the fragment only", `#bridge=4321&token=${TOKEN}`], ["the bare text with spaces", `  bridge=4321&token=${TOKEN}\n`]])(
    "enables Connect for a pasted link (%s), connects with its port and token, and clears the field",
    async (_label, text) => {
      const bridge = fakeBridge();
      const user = userEvent.setup();
      render(<AgentPanel bridge={bridge} initialLink={null} />);
      await user.click(screen.getByLabelText("Link from the agent"));
      await user.paste(text);
      expect(connectButton().disabled).toBe(false);
      await user.click(connectButton());
      expect(bridge.connect).toHaveBeenCalledTimes(1);
      expect(bridge.connect).toHaveBeenCalledWith({ port: 4321, token: TOKEN });
      expect((screen.getByLabelText("Link from the agent") as HTMLInputElement).value).toBe("");
    }
  );

  it("says the pasted link was recognised (the field is masked), without showing the token", async () => {
    const user = userEvent.setup();
    const { container } = render(<AgentPanel bridge={fakeBridge()} initialLink={null} />);
    await user.click(screen.getByLabelText("Link from the agent"));
    await user.paste(LINK);
    expect(screen.getByText("Link recognised (port 4321). Press Connect.")).toBeTruthy();
    expect(container.textContent).not.toContain(TOKEN);
  });

  it("shows the parse error for an invalid link, never echoes the token, and keeps Connect disabled", async () => {
    const bridge = fakeBridge();
    const user = userEvent.setup();
    const { container } = render(<AgentPanel bridge={bridge} initialLink={null} />);
    await user.click(screen.getByLabelText("Link from the agent"));
    await user.paste(`http://localhost:5173/#bridge=99999&token=${TOKEN}`);
    expect(screen.getByRole("alert").textContent).toMatch(/port/i);
    expect(container.textContent).not.toContain(TOKEN);
    expect(connectButton().disabled).toBe(true);
    expect(bridge.connect).not.toHaveBeenCalled();
  });

  it("with a link from the address bar, says it is ready, shows the port, and has no token text in the DOM", async () => {
    const bridge = fakeBridge();
    const user = userEvent.setup();
    const { container } = render(<AgentPanel bridge={bridge} initialLink={ready()} />);
    expect(screen.getByText("A link from an agent is ready (port 4321).")).toBeTruthy();
    expect(container.textContent).not.toContain(TOKEN);
    expect(container.innerHTML).not.toContain(TOKEN);
    expect(connectButton().disabled).toBe(false);
    expect(bridge.connect).not.toHaveBeenCalled(); // never by itself
    await user.click(connectButton());
    expect(bridge.connect).toHaveBeenCalledWith({ port: 4321, token: TOKEN });
  });

  it("shows an unusable link from the address bar as an error", () => {
    render(<AgentPanel bridge={fakeBridge()} initialLink={parseLink("#bridge=0&token=short")} />);
    expect(screen.getByRole("alert").textContent).toMatch(/link/i);
    expect(connectButton().disabled).toBe(true);
  });

  it("while connecting shows 'Connecting...' and disables Connect", () => {
    render(<AgentPanel bridge={fakeBridge({ phase: "connecting" })} initialLink={ready()} />);
    expect(screen.getByText("Connecting...")).toBeTruthy();
    expect(connectButton().disabled).toBe(true);
  });

  it("while connected says so and disables Connect", () => {
    render(<AgentPanel bridge={fakeBridge({ phase: "connected" })} initialLink={ready()} />);
    expect(screen.getByText(/Connected to the agent/)).toBeTruthy();
    expect(connectButton().disabled).toBe(true);
  });

  it("after a disconnect the same link can be used again", async () => {
    const bridge = fakeBridge();
    const user = userEvent.setup();
    const { rerender } = render(<AgentPanel bridge={bridge} initialLink={null} />);
    await user.click(screen.getByLabelText("Link from the agent"));
    await user.paste(LINK);
    await user.click(connectButton());
    rerender(<AgentPanel bridge={{ ...bridge, status: { phase: "closed", reason: "user" } }} initialLink={null} />);
    expect(connectButton().disabled).toBe(false);
    await user.click(connectButton());
    expect(bridge.connect).toHaveBeenCalledTimes(2);
    expect(bridge.connect).toHaveBeenLastCalledWith({ port: 4321, token: TOKEN });
  });

  const reasons: [Extract<ClientState, { phase: "closed" }>["reason"], RegExp][] = [
    ["bad-token", /token was refused.*Ask the agent for a new link/],
    ["another-tab", /Another tab is already connected to the agent\. Disconnect it there first\./],
    ["unreachable", /Could not reach the agent server on port 4321.*--web-url/],
    ["renewed", /new link/i],
    ["protocol", /update/i],
    ["server-gone", /ended the connection|closed/i],
    ["user", /Disconnected/],
  ];
  it.each(reasons)("explains a closed connection (%s) with the remedy", (reason, pattern) => {
    render(<AgentPanel bridge={fakeBridge({ phase: "closed", reason })} initialLink={ready()} />);
    const text = document.body.textContent ?? "";
    expect(text).toMatch(pattern);
  });

  it("names this page's own origin in the unreachable message", () => {
    render(<AgentPanel bridge={fakeBridge({ phase: "closed", reason: "unreachable" })} initialLink={ready()} />);
    expect(document.body.textContent).toContain(window.location.origin);
  });

  it("puts status and errors in one polite live region, and does not use role=status", () => {
    render(<AgentPanel bridge={fakeBridge({ phase: "closed", reason: "bad-token" })} initialLink={ready()} />);
    expect(document.querySelector("[aria-live='polite']")?.textContent).toMatch(/token was refused/);
    expect(screen.queryByRole("status")).toBeNull();
  });
});
