import { afterEach, describe, expect, it, vi } from "vitest";
import { BRIDGE_LIMITS, BRIDGE_PATH } from "@gcc/bridge";
import { createBridgeClient, BridgeFailure, type ClientState } from "./client";
import { FakeSocket, WELCOME } from "../test/fakeSocket";

const TOKEN = "tok_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123";

function setup(handler: (method: string, params: unknown) => Promise<unknown> = async () => ({ fine: true })) {
  const states: ClientState[] = [];
  const handled: { method: string; params: unknown }[] = [];
  const client = createBridgeClient({
    port: 4321,
    token: TOKEN,
    createSocket: FakeSocket.create,
    handler: async (method, params) => {
      handled.push({ method, params });
      return handler(method, params);
    },
    onState: (s) => states.push(s),
    version: "9.9.9",
  });
  return { client, states, handled };
}
/** connect, open and welcome. */
function connected(handler?: Parameters<typeof setup>[0]) {
  const s = setup(handler);
  s.client.connect();
  const socket = FakeSocket.last();
  socket.open();
  socket.receive(WELCOME);
  return { ...s, socket };
}
const flush = () => new Promise<void>((r) => setTimeout(r, 0));

afterEach(() => {
  vi.useRealTimers();
  FakeSocket.reset();
});

describe("connecting", () => {
  it("creates no socket until connect is called", () => {
    setup();
    expect(FakeSocket.instances).toHaveLength(0);
  });

  it("connects only to 127.0.0.1 at the port, on the bridge path, with no token in the URL", () => {
    const { client, states } = setup();
    client.connect();
    expect(FakeSocket.instances).toHaveLength(1);
    const url = FakeSocket.last().url;
    expect(url).toBe(`ws://127.0.0.1:4321${BRIDGE_PATH}`);
    expect(url).not.toContain(TOKEN);
    expect(states.at(-1)).toEqual({ phase: "connecting" });
  });

  it("refuses a port that is not a whole number from 1 to 65535", () => {
    for (const port of [0, 70000, 12.5, Number.NaN, "80@evil.example" as unknown as number]) {
      expect(() => createBridgeClient({ port, token: TOKEN, createSocket: FakeSocket.create, handler: async () => null, onState: () => {}, version: "1" })).toThrow();
    }
    expect(FakeSocket.instances).toHaveLength(0);
  });

  it("sends the hello with the token as the first message, and the token only there", () => {
    const { client, socket } = (() => {
      const s = setup();
      s.client.connect();
      return { client: s.client, socket: FakeSocket.last() };
    })();
    socket.open();
    expect(socket.sentJson()).toEqual([{ type: "hello", protocol: 1, token: TOKEN, client: { app: "gcc-web", version: "9.9.9" } }]);
    socket.receive(WELCOME);
    expect(client.state()).toEqual({ phase: "connected" });
    expect(socket.sent.filter((m) => m.includes(TOKEN))).toHaveLength(1);
  });

  it("calling connect twice does not open two sockets", () => {
    const { client } = setup();
    client.connect();
    client.connect();
    FakeSocket.last().open();
    client.connect();
    expect(FakeSocket.instances).toHaveLength(1);
  });

  it("gives up with 'unreachable' when no welcome arrives within the hello timeout", () => {
    vi.useFakeTimers();
    const { client, states } = setup();
    client.connect();
    FakeSocket.last().open();
    vi.advanceTimersByTime(BRIDGE_LIMITS.helloTimeoutMs + 1);
    expect(FakeSocket.last().closed?.code).toBe(1000);
    expect(states.at(-1)).toEqual({ phase: "closed", reason: "unreachable" });
    expect(client.state()).toEqual({ phase: "closed", reason: "unreachable" });
  });

  it("does not time out once the welcome has arrived", () => {
    vi.useFakeTimers();
    const { client } = setup();
    client.connect();
    FakeSocket.last().open();
    FakeSocket.last().receive(WELCOME);
    vi.advanceTimersByTime(BRIDGE_LIMITS.helloTimeoutMs * 3);
    expect(client.state()).toEqual({ phase: "connected" });
  });

  it("closes the socket when the first message is not a welcome", () => {
    const { client } = setup();
    client.connect();
    const socket = FakeSocket.last();
    socket.open();
    socket.receive({ type: "request", id: "r1", method: "get_state", params: {} });
    expect(socket.closed?.code).toBe(4400);
    expect(client.state()).toEqual({ phase: "closed", reason: "protocol" });
  });
});

describe("close codes", () => {
  const cases: [number, boolean, string][] = [
    [4401, false, "bad-token"],
    [4409, false, "another-tab"],
    [4410, true, "renewed"],
    [4400, true, "protocol"],
    [1006, false, "unreachable"],
    [1006, true, "server-gone"],
    [1001, true, "server-gone"],
    [4429, true, "server-gone"],
  ];
  it.each(cases)("code %i (welcomed: %s) is '%s'", (code, welcomed, reason) => {
    const { client } = setup();
    client.connect();
    const socket = FakeSocket.last();
    socket.open();
    if (welcomed) socket.receive(WELCOME);
    socket.serverClose(code);
    expect(client.state()).toEqual({ phase: "closed", reason });
  });

  it("never reconnects by itself", () => {
    vi.useFakeTimers();
    const { client } = connected();
    FakeSocket.last().serverClose(1006);
    vi.advanceTimersByTime(10 * 60_000);
    expect(FakeSocket.instances).toHaveLength(1);
    expect(client.state().phase).toBe("closed");
  });

  it("connect() on a closed client makes a fresh socket", () => {
    const { client } = connected();
    FakeSocket.last().serverClose(1001);
    client.connect();
    expect(FakeSocket.instances).toHaveLength(2);
    expect(client.state()).toEqual({ phase: "connecting" });
  });

  it("disconnect() closes with 1000 'user' and reports the user as the reason", async () => {
    const { client, socket, states } = connected();
    client.disconnect();
    expect(socket.closed).toEqual({ code: 1000, reason: "user" });
    expect(client.state()).toEqual({ phase: "closed", reason: "user" });
    await flush();
    expect(states.at(-1)).toEqual({ phase: "closed", reason: "user" });
    expect(states.filter((s) => s.phase === "closed")).toHaveLength(1);
  });

  it("ignores events from a socket that was replaced", () => {
    const { client } = connected();
    const old = FakeSocket.last();
    old.serverClose(1001);
    client.connect();
    const fresh = FakeSocket.last();
    old.serverClose(4401); // a late event from the old socket
    expect(client.state()).toEqual({ phase: "connecting" });
    fresh.open();
    fresh.receive(WELCOME);
    expect(client.state()).toEqual({ phase: "connected" });
  });
});

describe("requests", () => {
  it("answers a request with the handler's result", async () => {
    const { socket, handled } = connected(async () => ({ revision: 3 }));
    socket.receive({ type: "request", id: "r1", method: "get_state", params: {} });
    await flush();
    expect(handled).toEqual([{ method: "get_state", params: {} }]);
    expect(socket.sentJson().at(-1)).toEqual({ type: "response", id: "r1", ok: true, result: { revision: 3 } });
  });

  it("turns a BridgeFailure into an error reply, with its data", async () => {
    const { socket } = connected(async () => {
      throw new BridgeFailure("stale_revision", "The scene changed.", { currentRevision: 7 });
    });
    socket.receive({ type: "request", id: "r2", method: "set_preset", params: { preset: {} } });
    await flush();
    expect(socket.sentJson().at(-1)).toEqual({
      type: "response", id: "r2", ok: false, error: { code: "stale_revision", message: "The scene changed.", data: { currentRevision: 7 } },
    });
  });

  it("turns any other throw into a generic 'internal' error without leaking its text", async () => {
    const { socket } = connected(async () => {
      throw new Error("secret detail /home/me");
    });
    socket.receive({ type: "request", id: "r3", method: "get_state", params: {} });
    await flush();
    const reply = socket.sentJson().at(-1) as { ok: boolean; error: { code: string; message: string } };
    expect(reply.ok).toBe(false);
    expect(reply.error.code).toBe("internal");
    expect(reply.error.message).not.toContain("secret");
  });

  it("answers unknown_method for a method it does not have, without calling the handler", async () => {
    const { socket, handled } = connected();
    socket.receive({ type: "request", id: "r4", method: "format_disk", params: {} });
    await flush();
    expect(handled).toEqual([]);
    expect((socket.sentJson().at(-1) as { error: { code: string } }).error.code).toBe("unknown_method");
  });

  it("answers bad_request for invalid params, without calling the handler", async () => {
    const { socket, handled } = connected();
    socket.receive({ type: "request", id: "r5", method: "screenshot", params: { width: 5 } });
    socket.receive({ type: "request", id: "r6", method: "get_state", params: { extra: 1 } });
    await flush();
    expect(handled).toEqual([]);
    const replies = socket.sentJson().slice(1) as { id: string; error: { code: string } }[];
    expect(replies.map((r) => [r.id, r.error.code])).toEqual([["r5", "bad_request"], ["r6", "bad_request"]]);
  });

  it("answers bad_request for an apply_edits batch of 101 operations or none, but passes 100 to the handler", async () => {
    const { socket, handled } = connected();
    const batch = (n: number) => ({ edits: Array.from({ length: n }, (_, i) => ({ op: "setSeed", seed: i })) });
    socket.receive({ type: "request", id: "r7", method: "apply_edits", params: batch(101) });
    socket.receive({ type: "request", id: "r8", method: "apply_edits", params: batch(0) });
    socket.receive({ type: "request", id: "r9", method: "apply_edits", params: batch(BRIDGE_LIMITS.maxEditsPerBatch) });
    await flush();
    expect(handled).toHaveLength(1);
    const replies = socket.sentJson().slice(1) as { id: string; ok: boolean; error?: { code: string } }[];
    expect(replies.map((r) => [r.id, r.ok ? "ok" : r.error?.code])).toEqual([["r7", "bad_request"], ["r8", "bad_request"], ["r9", "ok"]]);
  });

  it("handles back-to-back requests in order even when the first handler is slower", async () => {
    const order: string[] = [];
    const { socket } = connected(async (method, params) => {
      const tag = (params as { tag?: string }).tag ?? method;
      if (tag === "slow") await new Promise((r) => setTimeout(r, 30));
      order.push(tag);
      return { tag };
    });
    socket.receive({ type: "request", id: "r1", method: "get_state", params: {} });
    socket.receive({ type: "request", id: "r2", method: "get_state", params: {} });
    await new Promise((r) => setTimeout(r, 60));
    expect(socket.sentJson().slice(1).map((m) => m.id)).toEqual(["r1", "r2"]);
  });

  it("starts the second handler only after the first has finished", async () => {
    const log: string[] = [];
    const { socket } = connected(async (_m, params) => {
      const tag = (params as { width?: number }).width === 16 ? "first" : "second";
      log.push(`start ${tag}`);
      await new Promise((r) => setTimeout(r, 20));
      log.push(`end ${tag}`);
      return {};
    });
    socket.receive({ type: "request", id: "r1", method: "screenshot", params: { width: 16 } });
    socket.receive({ type: "request", id: "r2", method: "screenshot", params: { width: 17 } });
    await new Promise((r) => setTimeout(r, 80));
    expect(log).toEqual(["start first", "end first", "start second", "end second"]);
  });

  it("drops a message longer than the limit before parsing it and closes with 4400", () => {
    const { client, socket, handled } = connected();
    const parse = vi.spyOn(JSON, "parse");
    socket.receive("x".repeat(BRIDGE_LIMITS.maxOutboundChars + 1));
    expect(parse).not.toHaveBeenCalled();
    parse.mockRestore();
    expect(socket.closed?.code).toBe(4400);
    expect(handled).toEqual([]);
    expect(client.state()).toEqual({ phase: "closed", reason: "protocol" });
  });

  it("closes with 4400 on a message that is not JSON, or not a request", () => {
    for (const bad of ["not json", JSON.stringify({ type: "banana" }), JSON.stringify([1])]) {
      FakeSocket.reset();
      const { client, socket } = connected();
      socket.receive(bad);
      expect(socket.closed?.code).toBe(4400);
      expect(client.state()).toEqual({ phase: "closed", reason: "protocol" });
    }
  });

  it("does not send a reply once the client was disconnected meanwhile", async () => {
    let release: () => void = () => {};
    const { client, socket } = connected(() => new Promise((r) => { release = () => r({}); }));
    socket.receive({ type: "request", id: "r1", method: "get_state", params: {} });
    await flush();
    client.disconnect();
    release();
    await flush();
    expect(socket.sentJson().filter((m) => m.type === "response")).toEqual([]);
  });

  it("does not run the handler of a request that was accepted but not started when the user disconnects", async () => {
    const { client, socket, handled } = connected();
    socket.receive({ type: "request", id: "r1", method: "set_preset", params: { preset: {} } });
    client.disconnect(); // before the queued handler gets its turn
    await flush();
    expect(handled).toEqual([]);
    expect(socket.sentJson().filter((m) => m.type === "response")).toEqual([]);
  });

  it("drops the queued requests on disconnect and on a server close; only the one already running finishes", async () => {
    for (const how of ["user", "server"] as const) {
      FakeSocket.reset();
      let release: () => void = () => {};
      const { client, socket, handled } = connected(() => new Promise((r) => { release = () => r({}); }));
      for (const id of ["r1", "r2", "r3"]) socket.receive({ type: "request", id, method: "get_state", params: {} });
      await flush();
      expect(handled).toHaveLength(1);
      if (how === "user") client.disconnect();
      else socket.serverClose(1006);
      release();
      await flush();
      await flush();
      expect(handled, how).toHaveLength(1);
    }
  });

  it("bounds the waiting requests: beyond the limit it answers busy without queueing", async () => {
    let release: () => void = () => {};
    const { socket, handled } = connected(() => new Promise((r) => { release = () => r({}); }));
    const total = BRIDGE_LIMITS.maxQueued + 3; // one running, maxQueued waiting, two too many
    for (let i = 1; i <= total; i++) socket.receive({ type: "request", id: `r${i}`, method: "get_state", params: {} });
    await flush();
    const busy = socket.sentJson().filter((m) => m.type === "response") as { id: string; error: { code: string } }[];
    expect(busy.map((m) => [m.id, m.error.code])).toEqual([
      ["r10", "busy"], ["r11", "busy"],
    ]);
    expect(handled).toHaveLength(1);
  });
});

describe("events", () => {
  it("sendPaused sends a paused event while connected, and nothing otherwise", () => {
    const { client, socket } = connected();
    client.sendPaused(true);
    expect(socket.sentJson().at(-1)).toEqual({ type: "event", name: "paused", paused: true });
    client.disconnect();
    const before = socket.sent.length;
    client.sendPaused(false);
    expect(socket.sent).toHaveLength(before);
  });
});
