import type { SocketLike } from "../bridge/client";

/** A stand-in for the browser WebSocket: records what the client sends and lets a test play the server. */
export class FakeSocket implements SocketLike {
  static instances: FakeSocket[] = [];
  static reset(): void {
    FakeSocket.instances = [];
  }
  /** The `createSocket` function to inject. */
  static create = (url: string): FakeSocket => new FakeSocket(url);
  static last(): FakeSocket {
    const s = FakeSocket.instances[FakeSocket.instances.length - 1];
    if (!s) throw new Error("no socket was created");
    return s;
  }

  readyState = 0; // CONNECTING
  sent: string[] = [];
  closed: { code?: number; reason?: string } | null = null;
  onopen: ((ev?: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: { code: number; reason: string }) => void) | null = null;
  onerror: ((ev?: unknown) => void) | null = null;

  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
  }

  send(data: string): void {
    this.sent.push(data);
  }

  /** What the client sent, parsed. */
  sentJson(): Record<string, unknown>[] {
    return this.sent.map((s) => JSON.parse(s) as Record<string, unknown>);
  }

  close(code?: number, reason?: string): void {
    if (this.readyState === 3) return;
    this.closed = { code, reason };
    this.readyState = 3;
    // like a browser: the close event follows asynchronously; tests call serverClose for the server's side
    queueMicrotask(() => this.onclose?.({ code: code ?? 1005, reason: reason ?? "" }));
  }

  /** The connection opens. */
  open(): void {
    this.readyState = 1;
    this.onopen?.();
  }

  /** The server sends a message (objects are stringified). */
  receive(message: unknown): void {
    this.onmessage?.({ data: typeof message === "string" ? message : JSON.stringify(message) });
  }

  /** The server (or the network) closes the connection. */
  serverClose(code: number, reason = ""): void {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }
}

export const WELCOME = {
  type: "welcome",
  protocol: 1,
  server: { name: "gcc-canvas-mcp", version: "0.0.0" },
  limits: { screenshotMaxWidth: 1600, screenshotMaxBytes: 2_000_000, maxPresetChars: 1_000_000 },
} as const;
