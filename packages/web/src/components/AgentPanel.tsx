import { useState } from "react";
import { parseLink, type ParsedLink } from "@gcc/bridge";
import type { CloseReason } from "../bridge/client";
import type { AgentBridge } from "../bridge/useAgentBridge";

const btn = "rounded border border-neutral-600 px-2 py-1 hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent";
const box = "min-w-0 rounded border border-neutral-700 bg-neutral-900 px-2 py-1";

interface Props {
  bridge: AgentBridge;
  /** A link that arrived in the address bar (already removed from it), or null. Never connected by itself. */
  initialLink: ParsedLink | null;
}

function closedMessage(reason: CloseReason, port: number | null): string {
  switch (reason) {
    case "bad-token":
      return "The token was refused: the link is from another run of the agent server or was renewed. Ask the agent for a new link.";
    case "another-tab":
      return "Another tab is already connected to the agent. Disconnect it there first.";
    case "unreachable":
      return `Could not reach the agent server${port !== null ? ` on port ${port}` : ""}. Is it running, and is the link from this session? If the link was made for a different address, this page's address (${window.location.origin}) must be the one the server was started with (--web-url).`;
    case "renewed":
      return "The agent made a new link and disconnected this tab. Ask the agent for the new link.";
    case "protocol":
      return "The agent server and this page do not speak the same version of the protocol. Update the app or the server.";
    case "server-gone":
      return "The agent server closed the connection. Ask the agent for a new link if it was restarted.";
    case "user":
      return "Disconnected.";
  }
}

export function AgentPanel({ bridge, initialLink }: Props) {
  // The link lives in memory only: never in storage, never rendered.
  const [known, setKnown] = useState<{ port: number; token: string } | null>(initialLink?.ok ? { port: initialLink.port, token: initialLink.token } : null);
  const [text, setText] = useState("");
  const pasted = text.trim() === "" ? null : parseLink(text);
  const link = pasted ? (pasted.ok ? pasted : null) : known;
  const error = pasted && !pasted.ok ? pasted.error : !known && initialLink && !initialLink.ok ? initialLink.error : null;
  const { status } = bridge;
  const busy = status.phase === "connecting" || status.phase === "connected";

  const connect = () => {
    if (!link) return;
    const next = { port: link.port, token: link.token };
    setKnown(next);
    setText("");
    bridge.connect(next);
  };

  const message =
    status.phase === "connecting" ? "Connecting..."
    : status.phase === "connected" ? `Connected to the agent${known ? ` on port ${known.port}` : ""}.`
    : status.phase === "closed" ? closedMessage(status.reason, known?.port ?? null)
    : known ? `A link from an agent is ready (port ${known.port}).`
    : "";

  return (
    <section aria-labelledby="agent-heading" className="flex flex-col gap-2 text-sm">
      <h2 id="agent-heading" className="font-semibold">Agent link</h2>
      <p className="text-neutral-400">
        An agent can read this scene, take pictures of it and change it while you watch. You can pause, disconnect and undo at any time. Nothing connects until you press Connect.
      </p>
      <label className="flex flex-col gap-1">
        <span>Link from the agent</span>
        <input type="password" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" spellCheck={false} placeholder="Paste the link here" className={box} />
      </label>
      {error && <p role="alert" className="text-red-400">{error}</p>}
      {pasted?.ok && <p aria-live="polite" className="text-neutral-400">Link recognised (port {pasted.port}). Press Connect.</p>}
      <div className="flex items-center gap-2">
        <button type="button" className={btn} disabled={!link || busy} onClick={connect}>Connect</button>
      </div>
      <p aria-live="polite" className="min-h-5 text-neutral-400">{message}</p>
    </section>
  );
}
