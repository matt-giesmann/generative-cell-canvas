import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Duplex } from "node:stream";
import {
  BRIDGE_LIMITS as L,
  BRIDGE_PATH,
  buildLink,
  CLOSE_CODES,
  eventSchema,
  helloSchema,
  PARAMS,
  PROTOCOL_VERSION,
  responseSchema,
  RESULTS,
  type BridgeReply,
  type ErrorCode,
  type Method,
} from "@gcc/bridge";
import { WebSocketServer, type RawData, type WebSocket } from "ws";
import { hostAllowed, makeToken, originAllowed, tokensEqual } from "./auth";
import { LiveDisabledError, type BridgeLike, type BridgeStatus, type LinkInfo } from "./live";

export interface BridgeOptions {
  enabled: boolean;
  /** The page address the link points at (from the server's own configuration, never from a tool argument). */
  webUrl: string;
  /** 0 lets the operating system pick a free port. */
  port: number;
  /** Exact page origins (`new URL(x).origin`) that may connect. */
  allowedOrigins: readonly string[];
  version: string;
  /** Diagnostics to stderr. Never given a token, a link, a preset or a header value. */
  log: (message: string) => void;
  // The rest is injectable for tests; the defaults are the numbers in BRIDGE_LIMITS.
  helloTimeoutMs?: number;
  heartbeatMs?: number;
  timeoutMs?: Partial<Record<Method, number>>;
  now?: () => number;
}

interface Conn {
  ws: WebSocket;
  authed: boolean;
  /** Set once the connection was dealt with (closed by us, or gone). */
  detached: boolean;
  /** We started closing this socket: nothing it sends from now on is looked at. */
  closing: boolean;
  windowStart: number;
  count: number;
  missedPongs: number;
  helloTimer: NodeJS.Timeout | undefined;
  releasePending: () => void;
  connectedAt?: string;
  appVersion?: string;
}

interface Pending {
  id: string;
  method: Method;
  text: string;
  startedAt: number;
  timer?: NodeJS.Timeout;
  resolve: (r: BridgeReply<unknown>) => void;
}

const fail = (code: ErrorCode, message: string, data?: { currentRevision?: number; retryAfterMs?: number }): BridgeReply<never> => ({
  ok: false,
  error: { code, message, ...(data ? { data } : {}) },
});

const NO_TAB = "No browser tab is connected to the agent link.";
const REFUSE_TEXT: Record<number, string> = { 403: "Forbidden", 404: "Not Found", 429: "Too Many Requests", 503: "Service Unavailable" };
const STOP_GRACE_MS = 2_000;
const RATE_WINDOW_MS = 10_000;

/**
 * The WebSocket listener the browser tab connects to. Loopback only; the Host, Origin and path are checked during
 * the HTTP upgrade (before a socket exists); the token travels in the first message and is compared in constant
 * time; one tab at a time. It logs only method names, codes and counts, never a token, link, preset or header.
 */
export class Bridge implements BridgeLike {
  private server: Server | undefined;
  private wss: WebSocketServer | undefined;
  private startPromise: Promise<void> | undefined;
  private stopPromise: Promise<void> | undefined;
  private token = makeToken();
  private current: Conn | undefined;
  private paused = false;
  /** Sockets that have not sent an accepted hello, oldest first. */
  private readonly unauthed = new Set<Conn>();
  private heartbeat: NodeJS.Timeout | undefined;
  private seq = 0;
  private queue: Pending[] = [];
  private inflight: Pending | undefined;
  private readonly now: () => number;

  constructor(private readonly o: BridgeOptions) {
    this.now = o.now ?? Date.now;
  }

  /** Test accessor: where the listener really is. */
  address(): { address: string; port: number } | undefined {
    const a = this.server?.address();
    return a && typeof a === "object" ? { address: (a as AddressInfo).address, port: (a as AddressInfo).port } : undefined;
  }

  status(): BridgeStatus {
    const conn = this.current;
    return {
      enabled: this.o.enabled,
      listening: this.server?.listening === true,
      connected: conn !== undefined,
      paused: conn !== undefined && this.paused,
      ...(this.address() ? { port: this.address()!.port } : {}),
      ...(conn?.connectedAt ? { tab: { connectedAt: conn.connectedAt, appVersion: conn.appVersion ?? "" } } : {}),
    };
  }

  async ensureStarted(opts: { renew?: boolean } = {}): Promise<LinkInfo> {
    if (!this.o.enabled) throw new LiveDisabledError();
    if (this.stopPromise) await this.stopPromise;
    if (!this.startPromise) {
      this.startPromise = this.listen().catch((err) => {
        this.startPromise = undefined;
        throw err;
      });
    }
    await this.startPromise;
    if (opts.renew) {
      this.token = makeToken();
      const conn = this.current;
      if (conn) {
        this.detach(conn);
        this.closeSocket(conn, CLOSE_CODES.renewed, "link renewed");
      }
    }
    const port = this.address()!.port;
    return { link: buildLink(this.o.webUrl, port, this.token), port, webUrl: this.o.webUrl };
  }

  async request(method: Method, params: unknown): Promise<BridgeReply<unknown>> {
    if (!this.current) return fail("no_tab", NO_TAB);
    const schema = PARAMS[method];
    const checked = schema.safeParse(params);
    if (!checked.success) return fail("bad_request", `The parameters for ${method} are not valid.`);
    if (this.inflight && this.queue.length >= L.maxQueued) return fail("busy", "The tab has too many requests waiting; try again in a moment.");
    const id = `r${this.seq + 1}`;
    const text = JSON.stringify({ type: "request", id, method, params: checked.data });
    if (text.length > L.maxOutboundChars) return fail("too_large", `The request is larger than the ${L.maxOutboundChars.toLocaleString("en-US")} characters the link carries.`);
    this.seq++;
    return new Promise((resolve) => {
      this.queue.push({ id, method, text, startedAt: this.now(), resolve });
      this.pump();
    });
  }

  async stop(): Promise<void> {
    if (this.stopPromise) return this.stopPromise;
    const { server, wss } = this;
    if (!server || !wss) return;
    this.stopPromise = this.doStop(server, wss).finally(() => {
      this.stopPromise = undefined;
    });
    return this.stopPromise;
  }

  // ---- listener -------------------------------------------------------------------------------------------

  private async listen(): Promise<void> {
    const server = createServer((_req, res) => {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end();
    });
    const wss = new WebSocketServer({ noServer: true, maxPayload: L.maxHelloBytes, perMessageDeflate: false });
    server.on("upgrade", (req, socket, head) => this.onUpgrade(wss, req, socket, head));
    wss.on("connection", (ws) => this.onConnection(ws));
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(this.o.port, "127.0.0.1", () => {
        server.off("error", reject);
        resolve();
      });
    });
    server.unref();
    this.server = server;
    this.wss = wss;
    this.o.log(`live link: listening on 127.0.0.1:${this.address()!.port}`);
  }

  private refuse(socket: Duplex, status: number, why: string): void {
    this.o.log(`live link: upgrade refused (${why})`);
    socket.on("error", () => {});
    socket.write(`HTTP/1.1 ${status} ${REFUSE_TEXT[status] ?? "Error"}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    socket.destroy();
  }

  private onUpgrade(wss: WebSocketServer, req: IncomingMessage, socket: Duplex, head: Buffer): void {
    const port = this.address()?.port ?? -1;
    if (!hostAllowed(req.headers.host, port)) return this.refuse(socket, 403, "host");
    if (!originAllowed(req.headers.origin, this.o.allowedOrigins)) return this.refuse(socket, 403, "origin");
    let path: string | undefined;
    try {
      path = new URL(req.url ?? "", "http://localhost").pathname;
    } catch {
      path = undefined;
    }
    if (path !== BRIDGE_PATH) return this.refuse(socket, 404, "path");
    // A newcomer never gets refused because of other peers (a wrong token is no reason to lock the real tab out; the token
    // has 192 bits, so guessing is not the threat). The cap on sockets without a hello is kept by closing the OLDEST of them.
    while (this.unauthed.size >= L.maxPendingHellos) {
      const oldest = this.unauthed.values().next().value as Conn;
      this.closeSocket(oldest, CLOSE_CODES.helloTimeout, "too many sockets waiting for a hello");
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
  }

  private onConnection(ws: WebSocket): void {
    const conn: Conn = {
      ws,
      authed: false,
      detached: false,
      closing: false,
      windowStart: this.now(),
      count: 0,
      missedPongs: 0,
      helloTimer: undefined,
      releasePending: () => {
        this.unauthed.delete(conn);
      },
    };
    this.unauthed.add(conn);
    conn.helloTimer = setTimeout(() => this.closeSocket(conn, CLOSE_CODES.helloTimeout, "no hello in time"), this.o.helloTimeoutMs ?? L.helloTimeoutMs);
    conn.helloTimer.unref();
    ws.on("error", () => {}); // ws closes the socket itself (for example 1009); the close event does the bookkeeping
    ws.on("pong", () => {
      conn.missedPongs = 0;
    });
    ws.on("message", (data, isBinary) => this.onMessage(conn, data, isBinary));
    ws.on("close", (code) => {
      conn.releasePending();
      clearTimeout(conn.helloTimer);
      const wasCurrent = this.current === conn;
      this.detach(conn);
      if (wasCurrent) this.o.log(`live link: tab disconnected (${code})`);
    });
  }

  private onMessage(conn: Conn, data: RawData, isBinary: boolean): void {
    if (conn.detached || conn.closing) return;
    const t = this.now();
    if (t - conn.windowStart >= RATE_WINDOW_MS) {
      conn.windowStart = t;
      conn.count = 0;
    }
    if (++conn.count > L.inboundMessagesPer10s) return this.closeSocket(conn, CLOSE_CODES.tooMany, "too many messages");
    if (isBinary) return this.closeSocket(conn, CLOSE_CODES.protocol, "text frames only");
    // Before the hello nothing big is parsed (the receiver's limit is already this small; this is the second line).
    if (!conn.authed && (data as Buffer).length > L.maxHelloBytes) return this.closeSocket(conn, CLOSE_CODES.protocol, "too large for a hello");
    let json: unknown;
    try {
      json = JSON.parse((data as Buffer).toString());
    } catch {
      return this.closeSocket(conn, CLOSE_CODES.protocol, "not JSON");
    }
    if (!conn.authed) return this.onHello(conn, json);
    this.onTabMessage(conn, json);
  }

  private onHello(conn: Conn, json: unknown): void {
    const hello = helloSchema.safeParse(json);
    if (!hello.success) return this.closeSocket(conn, CLOSE_CODES.protocol, "expected a hello");
    if (hello.data.protocol !== PROTOCOL_VERSION) {
      return this.closeSocket(conn, CLOSE_CODES.protocol, `protocol ${hello.data.protocol} is not supported; update the app or the server`);
    }
    if (!tokensEqual(hello.data.token, this.token)) {
      this.o.log("live link: hello refused (token)");
      return this.closeSocket(conn, CLOSE_CODES.badToken, "bad token");
    }
    // Only after a valid token: an unauthenticated peer must not learn whether a tab is connected.
    if (this.current) {
      this.o.log("live link: hello refused (another tab is connected)");
      return this.closeSocket(conn, CLOSE_CODES.anotherTab, "another tab is connected");
    }
    clearTimeout(conn.helloTimer);
    conn.releasePending();
    conn.authed = true;
    // The receiver started with the small hello limit; an authenticated tab may send what a screenshot needs.
    const receiver = (conn.ws as unknown as { _receiver?: { _maxPayload: number } })._receiver;
    if (receiver) receiver._maxPayload = L.maxInboundBytes;
    conn.connectedAt = new Date(this.now()).toISOString();
    conn.appVersion = hello.data.client.version;
    this.current = conn;
    this.paused = false;
    conn.ws.send(
      JSON.stringify({
        type: "welcome",
        protocol: PROTOCOL_VERSION,
        server: { name: "gcc-canvas", version: this.o.version },
        limits: { screenshotMaxWidth: L.screenshot.maxWidth, screenshotMaxBytes: L.screenshot.maxBytes, maxPresetChars: L.maxPresetChars },
      })
    );
    this.startHeartbeat();
    this.o.log("live link: tab connected");
  }

  private onTabMessage(conn: Conn, json: unknown): void {
    const response = responseSchema.safeParse(json);
    if (response.success) {
      const p = this.inflight;
      if (!p || p.id !== response.data.id) return; // a reply to a request that timed out, or an unknown id
      if (!response.data.ok) return this.finish(p, { ok: false, error: response.data.error });
      const result = RESULTS[p.method].safeParse(response.data.result);
      if (!result.success) return this.finish(p, fail("internal", "The tab sent a reply the server does not understand."));
      return this.finish(p, { ok: true, result: result.data });
    }
    const event = eventSchema.safeParse(json);
    if (event.success) {
      this.paused = event.data.paused;
      return;
    }
    this.closeSocket(conn, CLOSE_CODES.protocol, "unexpected message");
  }

  // ---- heartbeat ------------------------------------------------------------------------------------------

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeat = setInterval(() => {
      const conn = this.current;
      if (!conn) return;
      // One ping went a whole interval without a pong: gone, noticed at the second tick (about 30 s). A render that blocks
      // this process for a few seconds is far below the 15 s the tab has to answer, and the pong is read when the loop is free.
      if (conn.missedPongs >= 1) {
        conn.ws.terminate();
        return;
      }
      conn.missedPongs++;
      conn.ws.ping();
    }, this.o.heartbeatMs ?? L.heartbeatMs);
    this.heartbeat.unref();
  }

  private stopHeartbeat(): void {
    clearInterval(this.heartbeat);
    this.heartbeat = undefined;
  }

  // ---- connection bookkeeping -------------------------------------------------------------------------------

  private closeSocket(conn: Conn, code: number, reason: string): void {
    conn.closing = true;
    conn.releasePending();
    clearTimeout(conn.helloTimer);
    if (conn.ws.readyState === conn.ws.OPEN || conn.ws.readyState === conn.ws.CONNECTING) {
      conn.ws.close(code, reason);
      // A peer that never answers the close frame must not keep the socket for ws's default 30 s.
      setTimeout(() => conn.ws.terminate(), STOP_GRACE_MS).unref();
    }
  }

  /** The connection is gone or dropped on purpose: forget it and fail what was waiting for it. */
  private detach(conn: Conn): void {
    if (conn.detached) return;
    conn.detached = true;
    if (this.current !== conn) return;
    this.current = undefined;
    this.paused = false;
    this.stopHeartbeat();
    this.failAll(fail("no_tab", `${NO_TAB} The tab disconnected before it answered.`));
  }

  // ---- requests -------------------------------------------------------------------------------------------

  private pump(): void {
    const conn = this.current;
    if (this.inflight || !conn) return;
    const p = this.queue.shift();
    if (!p) return;
    this.inflight = p;
    const limit = this.o.timeoutMs?.[p.method] ?? L.timeoutMs[p.method];
    p.timer = setTimeout(() => this.finish(p, fail("timeout", `The tab did not answer ${p.method} in ${Math.round(limit / 1000)} s.`)), limit);
    p.timer.unref();
    p.startedAt = this.now();
    conn.ws.send(p.text, (err) => {
      if (err) this.finish(p, fail("no_tab", `${NO_TAB} The request could not be sent.`));
    });
  }

  private finish(p: Pending, reply: BridgeReply<unknown>): void {
    if (this.inflight !== p) return;
    clearTimeout(p.timer);
    this.inflight = undefined;
    this.o.log(`live link: ${p.method} ${reply.ok ? "ok" : reply.error.code} in ${this.now() - p.startedAt} ms`);
    p.resolve(reply);
    this.pump();
  }

  private failAll(reply: BridgeReply<never>): void {
    const waiting = this.queue.splice(0);
    const p = this.inflight;
    this.inflight = undefined;
    if (p) {
      clearTimeout(p.timer);
      p.resolve(reply);
    }
    for (const w of waiting) w.resolve(reply);
  }

  // ---- shutdown -------------------------------------------------------------------------------------------

  private async doStop(server: Server, wss: WebSocketServer): Promise<void> {
    this.stopHeartbeat();
    this.failAll(fail("no_tab", `${NO_TAB} The server is stopping.`));
    const clients = [...wss.clients];
    const closed = clients.map((ws) => new Promise<void>((resolve) => (ws.readyState === ws.CLOSED ? resolve() : (ws.once("close", () => resolve()), ws.close(CLOSE_CODES.goingAway, "server stopping")))));
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([Promise.all(closed), new Promise<void>((resolve) => (timer = setTimeout(resolve, STOP_GRACE_MS)))]);
    clearTimeout(timer);
    for (const ws of clients) ws.terminate();
    this.server = undefined;
    this.wss = undefined;
    this.startPromise = undefined;
    this.current = undefined;
    this.paused = false;
    await new Promise<void>((resolve) => wss.close(() => resolve()));
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
    this.o.log("live link: stopped");
  }
}
