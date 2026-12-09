import { BRIDGE_PATH, PROTOCOL_VERSION, type ErrorBody, type Method } from "@gcc/bridge";
import { renderPresetToPng } from "@gcc/node";
import { makePreset } from "@gcc/node/testing";
import { WebSocket } from "ws";

/** Tests only: a `ws` client that behaves like the browser tab (or misbehaves on purpose). */
export type ConnectOutcome =
  | { kind: "welcome"; message: Record<string, unknown> }
  | { kind: "closed"; code: number }
  /** The HTTP upgrade was refused with this status (no WebSocket was created). */
  | { kind: "refused"; status: number }
  /** The socket is open and no hello was sent (`hello: false`). */
  | { kind: "open" }
  | { kind: "error"; message: string };

export interface ConnectOptions {
  /** `ws://127.0.0.1:PORT` (the path is added). */
  base: string;
  /** Value of the Origin header; omit to send none. */
  origin?: string;
  token?: string;
  protocol?: number;
  /** Replaces the Host header. */
  host?: string;
  /** Default `BRIDGE_PATH`. */
  path?: string;
  /** Do not send a hello (it can be sent later with `send`). */
  hello?: boolean;
  /** Extra fields merged into the hello message. */
  helloExtra?: Record<string, unknown>;
  /** false: never answer pings (the ws client's automatic pong is switched off). */
  autoPong?: boolean;
}

export type Handler = (params: unknown) => unknown | Promise<unknown>;
/** Return this from a handler to answer with an error response. */
export class ReplyError {
  constructor(readonly error: ErrorBody) {}
}
/** Return this from a handler to never answer. */
export const NO_REPLY = Symbol("no reply");

export async function pngResult(width = 64): Promise<{ mimeType: "image/png"; data: string; width: number; height: number; bytes: number; revision: number }> {
  const r = await renderPresetToPng(makePreset({}), { width });
  if (!r.ok) throw new Error("fake tab: render failed");
  return { mimeType: "image/png", data: Buffer.from(r.data).toString("base64"), width: r.width, height: r.height, bytes: r.data.length, revision: 0 };
}

const CANNED: Record<Method, () => unknown | Promise<unknown>> = {
  get_state: () => ({
    revision: 0,
    paused: false,
    name: null,
    preset: { name: "x" },
    presetErrors: [],
    frame: { ok: true, cols: 2, rows: 2, cellLayers: 4, warnings: [] },
    pending: false,
    undoAvailable: false,
  }),
  set_preset: () => ({ revision: 1, warnings: [], frame: { ok: true, cols: 2, rows: 2, cellLayers: 4, warnings: [] } }),
  screenshot: () => pngResult(),
  apply_edits: () => ({ revision: 1, applied: 1, warnings: [], frame: { ok: true, cols: 2, rows: 2, cellLayers: 4, warnings: [] } }),
};

export class FakeTab {
  ws: WebSocket | undefined;
  private handlers = new Map<string, Handler>();
  private seen: { id: string; method: string; params: unknown }[] = [];
  private pings = 0;
  private closeWaiters: ((code: number) => void)[] = [];
  private closedCode: number | undefined;

  /** Scripted answer for a method (default: a canned valid result). */
  onRequest(method: string, handler: Handler): this {
    this.handlers.set(method, handler);
    return this;
  }

  received(): { id: string; method: string; params: unknown }[] {
    return this.seen;
  }

  pingsSeen(): number {
    return this.pings;
  }

  connect(o: ConnectOptions): Promise<ConnectOutcome> {
    return new Promise((resolve) => {
      const headers: Record<string, string> = {};
      if (o.host !== undefined) headers.Host = o.host;
      const ws = new WebSocket(`${o.base}${o.path ?? BRIDGE_PATH}`, {
        ...(o.origin !== undefined ? { origin: o.origin } : {}),
        headers,
        ...(o.autoPong === false ? { autoPong: false } : {}),
      });
      this.ws = ws;
      let settled = false;
      const done = (r: ConnectOutcome) => {
        if (!settled) {
          settled = true;
          resolve(r);
        }
      };
      ws.on("unexpected-response", (_req, res) => {
        res.resume();
        done({ kind: "refused", status: res.statusCode ?? 0 });
      });
      ws.on("error", (err) => done({ kind: "error", message: err.message }));
      ws.on("ping", () => {
        this.pings++;
      });
      ws.on("close", (code) => {
        this.closedCode = code;
        done({ kind: "closed", code });
        for (const w of this.closeWaiters.splice(0)) w(code);
      });
      ws.on("message", (data, isBinary) => {
        if (isBinary) return;
        const msg = JSON.parse(data.toString()) as Record<string, unknown>;
        if (msg.type === "welcome") done({ kind: "welcome", message: msg });
        else if (msg.type === "request") void this.answer(msg as { id: string; method: string; params: unknown });
      });
      ws.on("open", () => {
        if (o.hello === false) {
          done({ kind: "open" });
          return;
        }
        ws.send(
          JSON.stringify({
            type: "hello",
            protocol: o.protocol ?? PROTOCOL_VERSION,
            token: o.token ?? "",
            client: { app: "gcc-web", version: "test" },
            ...o.helloExtra,
          })
        );
      });
    });
  }

  private async answer(req: { id: string; method: string; params: unknown }): Promise<void> {
    this.seen.push(req);
    const handler = this.handlers.get(req.method) ?? (CANNED as Record<string, Handler | undefined>)[req.method];
    if (!handler) {
      this.send(JSON.stringify({ type: "response", id: req.id, ok: false, error: { code: "unknown_method", message: "unknown" } }));
      return;
    }
    const out = await handler(req.params);
    if (out === NO_REPLY) return;
    if (out instanceof ReplyError) this.send(JSON.stringify({ type: "response", id: req.id, ok: false, error: out.error }));
    else this.send(JSON.stringify({ type: "response", id: req.id, ok: true, result: out }));
  }

  /** Raw frame (text, or a Buffer to send binary). */
  send(raw: string | Buffer): void {
    this.ws?.send(raw);
  }

  sendEvent(paused: boolean): void {
    this.send(JSON.stringify({ type: "event", name: "paused", paused }));
  }

  /** Resolves with the close code (immediately if already closed). */
  closed(): Promise<number> {
    if (this.closedCode !== undefined) return Promise.resolve(this.closedCode);
    return new Promise((resolve) => this.closeWaiters.push(resolve));
  }

  close(): void {
    const ws = this.ws;
    if (ws && ws.readyState !== WebSocket.CLOSED) ws.terminate();
  }
}
