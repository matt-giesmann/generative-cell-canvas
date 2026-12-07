import {
  BRIDGE_LIMITS, BRIDGE_PATH, CLOSE_CODES, METHODS, PARAMS, PROTOCOL_VERSION, requestSchema, welcomeSchema,
  type ErrorBody, type ErrorCode, type Method,
} from "@gcc/bridge";

export type CloseReason = "unreachable" | "bad-token" | "another-tab" | "renewed" | "protocol" | "server-gone" | "user";
export type ClientState =
  | { phase: "idle" | "connecting" | "connected" }
  | { phase: "closed"; reason: CloseReason };

/** The part of the browser WebSocket the client uses (tests inject a fake). */
export interface SocketLike {
  readonly url: string;
  readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((ev?: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: { code: number; reason: string }) => void) | null;
  onerror: ((ev?: unknown) => void) | null;
}

/** Throw this from a handler to answer a request with an error that is safe to show the agent as it is. */
export class BridgeFailure extends Error {
  constructor(readonly code: ErrorCode, message: string, readonly data?: ErrorBody["data"]) {
    super(message);
    this.name = "BridgeFailure";
  }
}

export interface BridgeClientOptions {
  port: number;
  token: string;
  createSocket?: (url: string) => SocketLike;
  /** Runs one request. Called one at a time, in arrival order. */
  handler: (method: Method, params: unknown) => Promise<unknown>;
  onState: (state: ClientState) => void;
  version: string;
}

export interface BridgeClient {
  /** Opens a socket. Does nothing while one is connecting or connected. Never called by the client itself again: there is no reconnect. */
  connect(): void;
  /** Closes with 1000 "user". */
  disconnect(): void;
  state(): ClientState;
  /** Tells the server the pause state (only while connected). */
  sendPaused(paused: boolean): void;
}

const MAX_ERROR_MESSAGE = 4000;

function reasonFor(code: number, welcomed: boolean): CloseReason {
  switch (code) {
    case CLOSE_CODES.badToken: return "bad-token";
    case CLOSE_CODES.anotherTab: return "another-tab";
    case CLOSE_CODES.renewed: return "renewed";
    case CLOSE_CODES.protocol: return "protocol";
    default: return welcomed ? "server-gone" : "unreachable";
  }
}

/**
 * The tab's side of the protocol, framework free. The URL is built here from the port alone: always
 * ws://127.0.0.1, never a host from outside. The token goes out once, in the hello message, never in the URL.
 */
export function createBridgeClient(opts: BridgeClientOptions): BridgeClient {
  const { port, token, handler, onState, version } = opts;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("The bridge port must be a whole number from 1 to 65535.");
  const createSocket = opts.createSocket ?? ((url: string) => new WebSocket(url) as unknown as SocketLike);

  let current: ClientState = { phase: "idle" };
  let socket: SocketLike | null = null;
  let welcomed = false;
  let helloTimer: ReturnType<typeof setTimeout> | undefined;
  /** Accepted requests that have not started, handled one at a time in order (one running and at most `maxQueued` waiting, like the server). Emptied when the socket goes. */
  const queue: (() => Promise<void>)[] = [];
  let running = false;
  let executing = false;

  const set = (next: ClientState) => {
    current = next;
    onState(next);
  };
  const clearTimer = () => {
    if (helloTimer !== undefined) clearTimeout(helloTimer);
    helloTimer = undefined;
  };
  /** Closes the current socket ourselves and reports `reason`; a later close event from it is ignored. */
  const shut = (sock: SocketLike, code: number, text: string, reason: CloseReason) => {
    clearTimer();
    if (socket === sock) socket = null;
    queue.length = 0;
    sock.close(code, text);
    set({ phase: "closed", reason });
  };

  const send = (sock: SocketLike, message: unknown) => {
    if (socket !== sock || sock.readyState !== 1) return;
    sock.send(JSON.stringify(message));
  };
  const reply = (sock: SocketLike, id: string, outcome: { ok: true; result: unknown } | { ok: false; error: ErrorBody }) =>
    send(sock, { type: "response", id, ...outcome });
  const errorBody = (code: ErrorCode, message: string, data?: ErrorBody["data"]): ErrorBody => ({
    code,
    message: message.slice(0, MAX_ERROR_MESSAGE),
    ...(data ? { data } : {}),
  });

  const serve = (sock: SocketLike, id: string, method: string, rawParams: unknown) => {
    if (!(METHODS as readonly string[]).includes(method)) {
      reply(sock, id, { ok: false, error: errorBody("unknown_method", `This tab does not have a method called ${method.slice(0, 40)}.`) });
      return;
    }
    const m = method as Method;
    const params = PARAMS[m].safeParse(rawParams ?? {});
    if (!params.success) {
      reply(sock, id, { ok: false, error: errorBody("bad_request", `The parameters for ${m} are not valid.`) });
      return;
    }
    if (queue.length + (executing ? 1 : 0) > BRIDGE_LIMITS.maxQueued) {
      reply(sock, id, { ok: false, error: errorBody("busy", "The tab has too many requests waiting; try again in a moment.") });
      return;
    }
    queue.push(async () => {
      try {
        const result = await handler(m, params.data);
        reply(sock, id, { ok: true, result });
      } catch (err) {
        if (err instanceof BridgeFailure) reply(sock, id, { ok: false, error: errorBody(err.code, err.message, err.data) });
        else reply(sock, id, { ok: false, error: errorBody("internal", "The tab could not complete the request.") });
      }
    });
    void drain(sock);
  };

  /** Runs the queued requests one at a time. A request is only started while its socket is still the current one. */
  const drain = async (sock: SocketLike) => {
    if (running) return;
    running = true;
    try {
      // The first await lets the caller finish (a disconnect right after the message arrives must stop the handler).
      await Promise.resolve();
      for (let job = queue.shift(); job; job = queue.shift()) {
        if (socket !== sock) break;
        executing = true;
        try {
          await job();
        } finally {
          executing = false;
        }
      }
    } finally {
      running = false;
    }
  };

  const onMessage = (sock: SocketLike, data: unknown) => {
    if (typeof data !== "string" || data.length > BRIDGE_LIMITS.maxOutboundChars) {
      shut(sock, CLOSE_CODES.protocol, "message not accepted", "protocol");
      return;
    }
    let json: unknown;
    try {
      json = JSON.parse(data);
    } catch {
      shut(sock, CLOSE_CODES.protocol, "not JSON", "protocol");
      return;
    }
    if (!welcomed) {
      if (!welcomeSchema.safeParse(json).success) {
        shut(sock, CLOSE_CODES.protocol, "expected welcome", "protocol");
        return;
      }
      welcomed = true;
      clearTimer();
      set({ phase: "connected" });
      return;
    }
    const req = requestSchema.safeParse(json);
    if (!req.success) {
      shut(sock, CLOSE_CODES.protocol, "expected a request", "protocol");
      return;
    }
    serve(sock, req.data.id, req.data.method, req.data.params);
  };

  return {
    connect() {
      if (current.phase === "connecting" || current.phase === "connected") return;
      welcomed = false;
      queue.length = 0;
      const sock = createSocket(`ws://127.0.0.1:${port}${BRIDGE_PATH}`);
      socket = sock;
      set({ phase: "connecting" });
      sock.onopen = () => {
        if (socket !== sock) return;
        sock.send(JSON.stringify({ type: "hello", protocol: PROTOCOL_VERSION, token, client: { app: "gcc-web", version } }));
        helloTimer = setTimeout(() => {
          if (socket === sock && !welcomed) shut(sock, CLOSE_CODES.normal, "no welcome", "unreachable");
        }, BRIDGE_LIMITS.helloTimeoutMs);
      };
      sock.onmessage = (ev) => {
        if (socket === sock) onMessage(sock, ev.data);
      };
      sock.onerror = () => {}; // the close event that follows carries the news
      sock.onclose = (ev) => {
        if (socket !== sock) return;
        clearTimer();
        socket = null;
        queue.length = 0;
        set({ phase: "closed", reason: reasonFor(ev.code, welcomed) });
      };
    },
    disconnect() {
      const sock = socket;
      if (!sock) return;
      shut(sock, CLOSE_CODES.normal, "user", "user");
    },
    state: () => current,
    sendPaused(paused) {
      if (socket && welcomed) send(socket, { type: "event", name: "paused", paused });
    },
  };
}
