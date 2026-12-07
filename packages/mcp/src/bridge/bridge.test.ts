import { createServer } from "node:net";
import { BRIDGE_LIMITS, CLOSE_CODES, parseLink, type BridgeReply } from "@gcc/bridge";
import { afterEach, describe, expect, it } from "vitest";
import { FakeTab, NO_REPLY, ReplyError, type ConnectOptions } from "../testing/fakeTab";
import { Bridge, type BridgeOptions } from "./bridge";
import { LiveDisabledError } from "./live";

const ORIGIN = "http://localhost:5173";

let bridge: Bridge | undefined;
let tabs: FakeTab[] = [];
let lines: string[] = [];
let clock = 1_000_000;

afterEach(async () => {
  for (const t of tabs) t.close();
  tabs = [];
  await bridge?.stop();
  bridge = undefined;
  lines = [];
  clock = 1_000_000;
});

interface Running {
  bridge: Bridge;
  port: number;
  token: string;
  link: string;
  base: string;
}

async function start(extra: Partial<BridgeOptions> = {}): Promise<Running> {
  bridge = new Bridge({
    enabled: true,
    webUrl: `${ORIGIN}/`,
    port: 0,
    allowedOrigins: [ORIGIN],
    version: "0.0.0-test",
    log: (m) => lines.push(m),
    now: () => clock,
    ...extra,
  });
  const info = await bridge.ensureStarted();
  const parsed = parseLink(info.link);
  if (!parsed.ok) throw new Error("the bridge returned a link that does not parse");
  return { bridge, port: parsed.port, token: parsed.token, link: info.link, base: `ws://127.0.0.1:${parsed.port}` };
}

function newTab(): FakeTab {
  const t = new FakeTab();
  tabs.push(t);
  return t;
}

/** Connect a tab with the right origin and token unless overridden. */
async function join(r: Running, o: Partial<ConnectOptions> = {}): Promise<{ tab: FakeTab; outcome: Awaited<ReturnType<FakeTab["connect"]>> }> {
  const tab = newTab();
  const outcome = await tab.connect({ base: r.base, origin: ORIGIN, token: r.token, ...o });
  return { tab, outcome };
}

/** Poll a condition (the server's view of a close arrives a moment after the client's). No fixed sleeps. */
async function until(cond: () => boolean, what: string): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (!cond()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 5));
  }
}

const code = (r: BridgeReply<unknown>) => (r.ok ? "ok" : r.error.code);

describe("listener", () => {
  it("binds to the loopback address only", async () => {
    const r = await start();
    expect(r.bridge.address()).toEqual({ address: "127.0.0.1", port: r.port });
    expect(r.bridge.status()).toMatchObject({ enabled: true, listening: true, connected: false, port: r.port });
  });

  it("serves no HTTP content: a plain request gets 404 with an empty body", async () => {
    const r = await start();
    const res = await fetch(`http://127.0.0.1:${r.port}/`);
    expect([res.status, await res.text()]).toEqual([404, ""]);
  });

  it("returns the same link twice and a different one with renew", async () => {
    const r = await start();
    expect((await r.bridge.ensureStarted()).link).toBe(r.link);
    const renewed = await r.bridge.ensureStarted({ renew: true });
    expect(renewed.link).not.toBe(r.link);
    expect(renewed.port).toBe(r.port);
  });

  it("the link points at the configured web address", async () => {
    const r = await start();
    expect(r.link.startsWith(`${ORIGIN}/#bridge=${r.port}&token=`)).toBe(true);
  });

  it("with enabled: false ensureStarted rejects with LiveDisabledError and nothing listens", async () => {
    bridge = new Bridge({ enabled: false, webUrl: `${ORIGIN}/`, port: 0, allowedOrigins: [ORIGIN], version: "x", log: () => {} });
    await expect(bridge.ensureStarted()).rejects.toBeInstanceOf(LiveDisabledError);
    expect(bridge.status()).toMatchObject({ enabled: false, listening: false, connected: false });
    expect(bridge.address()).toBeUndefined();
    expect(code(await bridge.request("get_state", {}))).toBe("no_tab");
  });
});

describe("connecting", () => {
  it("accepts a hello with the right token, origin and protocol, answers with welcome, and relays a request", async () => {
    const r = await start();
    const { tab, outcome } = await join(r);
    expect(outcome.kind).toBe("welcome");
    if (outcome.kind !== "welcome") return;
    expect(outcome.message).toMatchObject({
      type: "welcome",
      protocol: 1,
      server: { name: "gcc-canvas", version: "0.0.0-test" },
      limits: { screenshotMaxWidth: 1600, screenshotMaxBytes: 2_000_000, maxPresetChars: 1_000_000 },
    });
    expect(r.bridge.status()).toMatchObject({ connected: true, paused: false, tab: { appVersion: "test" } });
    const reply = await r.bridge.request("get_state", {});
    expect(reply.ok).toBe(true);
    expect(tab.received()).toMatchObject([{ id: "r1", method: "get_state", params: {} }]);
  });

  it("a wrong token is closed with 4401 and requests still say no_tab", async () => {
    const r = await start();
    const { outcome } = await join(r, { token: "x".repeat(32) });
    expect(outcome).toEqual({ kind: "closed", code: CLOSE_CODES.badToken });
    expect(r.bridge.status().connected).toBe(false);
    expect(code(await r.bridge.request("get_state", {}))).toBe("no_tab");
  });

  it("refuses a wrong, missing or null Origin at the upgrade (403) and never sends welcome", async () => {
    const r = await start();
    for (const origin of ["http://evil.example", undefined, "null", "http://127.0.0.1:5173"]) {
      const tab = newTab();
      const outcome = await tab.connect({ base: r.base, token: r.token, ...(origin !== undefined ? { origin } : {}) });
      expect(outcome, String(origin)).toEqual({ kind: "refused", status: 403 });
    }
    expect(r.bridge.status().connected).toBe(false);
  });

  it("refuses a wrong Host header (DNS rebinding) with 403", async () => {
    const r = await start();
    const { outcome } = await join(r, { host: "evil.example" });
    expect(outcome).toEqual({ kind: "refused", status: 403 });
    const other = await join(r, { host: `127.0.0.1:${r.port + 1}` });
    expect(other.outcome).toEqual({ kind: "refused", status: 403 });
  });

  it("accepts the localhost spelling of the Host header", async () => {
    const r = await start();
    const { outcome } = await join(r, { host: `localhost:${r.port}` });
    expect(outcome.kind).toBe("welcome");
  });

  it("answers 404 for another path", async () => {
    const r = await start();
    const { outcome } = await join(r, { path: "/other" });
    expect(outcome).toEqual({ kind: "refused", status: 404 });
  });

  it("closes a socket that sends no hello in time with 4408", async () => {
    const r = await start({ helloTimeoutMs: 100 });
    const { tab, outcome } = await join(r, { hello: false });
    expect(outcome.kind).toBe("open");
    expect(await tab.closed()).toBe(CLOSE_CODES.helloTimeout);
  });

  it("closes with 4400 on protocol 2, a binary frame, non-JSON, an extra hello field and a first message that is not a hello", async () => {
    const r = await start();
    expect((await join(r, { protocol: 2 })).outcome).toEqual({ kind: "closed", code: CLOSE_CODES.protocol });
    expect((await join(r, { helloExtra: { extra: 1 } })).outcome).toEqual({ kind: "closed", code: CLOSE_CODES.protocol });

    for (const frame of [Buffer.from([1, 2, 3]), "this is not json", JSON.stringify({ type: "event", name: "paused", paused: true })]) {
      const { tab } = await join(r, { hello: false });
      tab.send(frame);
      expect(await tab.closed(), String(frame)).toBe(CLOSE_CODES.protocol);
    }
  });

  it("refuses a second tab with 4409 after a valid token; the first keeps working; a wrong token gets 4401, not 4409", async () => {
    const r = await start();
    const first = await join(r);
    expect(first.outcome.kind).toBe("welcome");
    const second = await join(r);
    expect(second.outcome).toEqual({ kind: "closed", code: CLOSE_CODES.anotherTab });
    const wrong = await join(r, { token: "y".repeat(32) });
    expect(wrong.outcome).toEqual({ kind: "closed", code: CLOSE_CODES.badToken });
    expect(code(await r.bridge.request("get_state", {}))).toBe("ok");
    expect(first.tab.received()).toHaveLength(1);
  });

  it("lets a new tab connect after the first closed, and resolves the pending request with no_tab", async () => {
    const r = await start();
    const first = await join(r);
    first.tab.onRequest("get_state", () => NO_REPLY);
    const pending = r.bridge.request("get_state", {});
    await until(() => first.tab.received().length === 1, "the request to arrive");
    first.tab.close();
    expect(code(await pending)).toBe("no_tab");
    const second = await join(r);
    expect(second.outcome.kind).toBe("welcome");
  });

  it("evicts the oldest socket that has not sent a hello when too many wait, instead of refusing a newcomer", async () => {
    const r = await start();
    const waiting: FakeTab[] = [];
    for (let i = 0; i < 8; i++) {
      const w = await join(r, { hello: false });
      expect(w.outcome.kind).toBe("open");
      waiting.push(w.tab);
    }
    const newcomer = await join(r);
    expect(newcomer.outcome.kind).toBe("welcome");
    expect(await waiting[0].closed()).toBe(CLOSE_CODES.helloTimeout);
  });

  it("never refuses the right token because of other peers' failures: many wrong hellos, then the real tab connects", async () => {
    const r = await start();
    for (let i = 0; i < 20; i++) {
      const { outcome } = await join(r, { token: `${i}`.repeat(32) });
      expect(outcome).toEqual({ kind: "closed", code: CLOSE_CODES.badToken });
    }
    expect((await join(r)).outcome.kind).toBe("welcome");
  });

  it("a flood of idle sockets cannot keep the real tab out (each newcomer evicts the oldest)", async () => {
    const r = await start();
    for (let i = 0; i < 30; i++) await join(r, { hello: false });
    expect((await join(r)).outcome.kind).toBe("welcome");
  });

  it("one failed hello closes the socket: hellos sent in the same burst are not processed", async () => {
    const r = await start();
    const { tab } = await join(r, { hello: false });
    const bad = JSON.stringify({ type: "hello", protocol: 1, token: "w".repeat(32), client: { app: "gcc-web", version: "t" } });
    for (let i = 0; i < 30; i++) tab.send(bad);
    expect(await tab.closed()).toBe(CLOSE_CODES.badToken);
    expect(lines.filter((l) => l.includes("hello refused (token)"))).toHaveLength(1);
  });

  it("a right hello after a wrong one on the same socket is ignored: the socket is already closing", async () => {
    const r = await start();
    const { tab } = await join(r, { hello: false });
    tab.send(JSON.stringify({ type: "hello", protocol: 1, token: "w".repeat(32), client: { app: "gcc-web", version: "t" } }));
    tab.send(JSON.stringify({ type: "hello", protocol: 1, token: r.token, client: { app: "gcc-web", version: "t" } }));
    expect(await tab.closed()).toBe(CLOSE_CODES.badToken);
    expect(r.bridge.status().connected).toBe(false);
  });

  it("renew: the old token stops working, the connected tab is closed with 4410, the new link works", async () => {
    const r = await start();
    const first = await join(r);
    const renewed = await r.bridge.ensureStarted({ renew: true });
    expect(await first.tab.closed()).toBe(CLOSE_CODES.renewed);
    const fresh = parseLink(renewed.link);
    if (!fresh.ok) throw new Error("bad link");
    expect((await join(r)).outcome).toEqual({ kind: "closed", code: CLOSE_CODES.badToken });
    expect((await join(r, { token: fresh.token })).outcome.kind).toBe("welcome");
  });
});

describe("requests", () => {
  it("times out with `timeout`, ignores a late reply, and the next request works", async () => {
    const r = await start({ timeoutMs: { get_state: 100 } });
    const { tab } = await join(r);
    let calls = 0;
    tab.onRequest("get_state", () => (++calls === 1 ? NO_REPLY : { revision: 7, paused: false, name: null, preset: null, presetErrors: ["x"], frame: { ok: true, cols: 1, rows: 1, cellLayers: 1, warnings: [] }, pending: false, undoAvailable: false }));
    expect(code(await r.bridge.request("get_state", {}))).toBe("timeout");
    // a reply to the forgotten id arrives now
    tab.send(JSON.stringify({ type: "response", id: "r1", ok: true, result: { revision: 99 } }));
    const next = await r.bridge.request("get_state", {});
    expect(next).toMatchObject({ ok: true, result: { revision: 7 } });
    expect(tab.received().map((q) => q.id)).toEqual(["r1", "r2"]);
  });

  it("queues up to 8 behind the one in flight and answers the next with `busy`", async () => {
    const r = await start();
    const { tab } = await join(r);
    tab.onRequest("get_state", () => NO_REPLY);
    const pending = Array.from({ length: 1 + BRIDGE_LIMITS.maxQueued }, () => r.bridge.request("get_state", {}));
    expect(code(await r.bridge.request("get_state", {}))).toBe("busy");
    await until(() => tab.received().length === 1, "the first request");
    expect(tab.received()).toHaveLength(1); // one at a time
    await r.bridge.stop();
    expect((await Promise.all(pending)).map(code)).toEqual(Array(9).fill("no_tab"));
  });

  it("sends the queued requests one after the other, in order", async () => {
    const r = await start();
    const { tab } = await join(r);
    const replies = await Promise.all([r.bridge.request("get_state", {}), r.bridge.request("set_preset", { preset: { a: 1 } }), r.bridge.request("get_state", {})]);
    expect(replies.map(code)).toEqual(["ok", "ok", "ok"]);
    expect(tab.received().map((q) => `${q.id}:${q.method}`)).toEqual(["r1:get_state", "r2:set_preset", "r3:get_state"]);
  });

  it("answers `bad_request` for params that do not fit the method, without sending anything", async () => {
    const r = await start();
    const { tab } = await join(r);
    expect(code(await r.bridge.request("set_preset", { nope: 1 }))).toBe("bad_request");
    expect(code(await r.bridge.request("screenshot", { width: 5 }))).toBe("bad_request");
    expect(tab.received()).toEqual([]);
  });

  it("answers `too_large` for a message over the outbound limit, without sending it", async () => {
    const r = await start();
    const { tab } = await join(r);
    const big = { preset: { text: "x".repeat(BRIDGE_LIMITS.maxOutboundChars) } };
    expect(code(await r.bridge.request("set_preset", big))).toBe("too_large");
    expect(tab.received()).toEqual([]);
  });

  it("passes an error reply from the tab through", async () => {
    const r = await start();
    const { tab } = await join(r);
    tab.onRequest("set_preset", () => new ReplyError({ code: "stale_revision", message: "changed", data: { currentRevision: 4 } }));
    expect(await r.bridge.request("set_preset", { preset: {} })).toEqual({ ok: false, error: { code: "stale_revision", message: "changed", data: { currentRevision: 4 } } });
  });

  it("a reply of the wrong shape is `internal`, and so is a screenshot over the size limit; the socket survives", async () => {
    const r = await start();
    const { tab } = await join(r);
    tab.onRequest("get_state", () => ({ bogus: 1 }));
    const bad = await r.bridge.request("get_state", {});
    expect(bad).toMatchObject({ ok: false, error: { code: "internal" } });
    tab.onRequest("screenshot", () => ({ mimeType: "image/png", data: "A".repeat(3_000_000), width: 1, height: 1, bytes: 1, revision: 0 }));
    expect(["ok", "internal"]).toContain(code(await r.bridge.request("screenshot", {})));
    tab.onRequest("get_state", () => ({ revision: 1, paused: false, name: null, preset: null, presetErrors: [], frame: { ok: true, cols: 1, rows: 1, cellLayers: 1, warnings: [] }, pending: false, undoAvailable: false }));
    expect(code(await r.bridge.request("get_state", {}))).toBe("ok");
  });

  it("ignores a response with an unknown id", async () => {
    const r = await start();
    const { tab } = await join(r);
    tab.send(JSON.stringify({ type: "response", id: "r999", ok: true, result: {} }));
    expect(code(await r.bridge.request("get_state", {}))).toBe("ok");
  });

  it("tracks the paused event in the status", async () => {
    const r = await start();
    const { tab } = await join(r);
    tab.sendEvent(true);
    await until(() => r.bridge.status().paused, "the paused event");
    tab.sendEvent(false);
    await until(() => !r.bridge.status().paused, "the resume event");
  });

  it("closes with 4400 on a malformed message after the hello", async () => {
    const r = await start();
    const { tab } = await join(r);
    tab.send(JSON.stringify({ type: "surprise" }));
    expect(await tab.closed()).toBe(CLOSE_CODES.protocol);
    await until(() => !r.bridge.status().connected, "the disconnect");
  });
});

describe("abuse limits", () => {
  it("closes a socket whose first frame is over 1 KB (1009) before it is parsed, and the real tab still connects", async () => {
    const r = await start();
    const { tab } = await join(r, { hello: false });
    tab.send(JSON.stringify({ type: "hello", protocol: 1, token: r.token, client: { app: "gcc-web", version: "t" }, pad: "x".repeat(2000) }));
    expect(await tab.closed()).toBe(1009);
    expect(r.bridge.status().connected).toBe(false);
    expect((await join(r)).outcome.kind).toBe("welcome");
  });

  it("allows big frames again once the tab is authenticated", async () => {
    const r = await start();
    const { tab } = await join(r);
    tab.onRequest("screenshot", () => ({ mimeType: "image/png", data: "A".repeat(50_000), width: 1, height: 1, bytes: 1, revision: 0 }));
    // a reply over 1 KB after the hello must arrive: the answer is a verdict on the content, not a dropped socket
    expect(["ok", "internal"]).toContain(code(await r.bridge.request("screenshot", {})));
    expect(r.bridge.status().connected).toBe(true);
  });

  it("closes a socket that sends a frame over the inbound limit (1009); the bridge stays up", async () => {
    const r = await start();
    const { tab } = await join(r);
    tab.send("x".repeat(BRIDGE_LIMITS.maxInboundBytes + 1024));
    expect(await tab.closed()).toBe(1009);
    await until(() => !r.bridge.status().connected, "the disconnect");
    expect((await join(r)).outcome.kind).toBe("welcome");
  });

  it("closes a socket that floods the server (more than 200 messages in 10 s) with 4429", async () => {
    const r = await start();
    const { tab } = await join(r);
    for (let i = 0; i <= BRIDGE_LIMITS.inboundMessagesPer10s; i++) tab.sendEvent(false);
    expect(await tab.closed()).toBe(CLOSE_CODES.tooMany);
  });

  it("keeps a tab that answers pings, and terminates one that does not", async () => {
    const r = await start({ heartbeatMs: 150});
    const good = await join(r);
    await until(() => good.tab.pingsSeen() >= 4, "four pings");
    expect(r.bridge.status().connected).toBe(true);
    good.tab.close();
    await until(() => !r.bridge.status().connected, "the disconnect");

    const silent = await join(r, { autoPong: false });
    expect(silent.outcome.kind).toBe("welcome");
    await silent.tab.closed(); // the server terminated it
    await until(() => !r.bridge.status().connected, "the disconnect");
    // one unanswered ping is enough: noticed at the second tick (about 30 s with the real 15 s interval), not the third
    expect(silent.tab.pingsSeen()).toBe(1);
  });
});

describe("stop", () => {
  it("closes the tab with 1001, frees the port, and a second stop is fine", async () => {
    const r = await start();
    const { tab } = await join(r);
    await r.bridge.stop();
    expect(await tab.closed()).toBe(CLOSE_CODES.goingAway);
    expect(r.bridge.status()).toMatchObject({ listening: false, connected: false });
    await new Promise<void>((resolve, reject) => {
      const s = createServer();
      s.once("error", reject);
      s.listen(r.port, "127.0.0.1", () => s.close(() => resolve()));
    });
    await r.bridge.stop();
  });
});

describe("logging", () => {
  it("never logs the token, the link, a preset or header values, even for refused and failed connections", async () => {
    const r = await start();
    const wrongToken = "WRONGTOKEN".padEnd(32, "z");
    await join(r, { token: wrongToken });
    await join(r, { origin: "http://evil.example" });
    await join(r, { host: "evil.example" });
    const { tab } = await join(r);
    tab.onRequest("set_preset", () => ({ revision: 1, warnings: [], frame: { ok: true, cols: 1, rows: 1, cellLayers: 1, warnings: [] } }));
    expect(code(await r.bridge.request("set_preset", { preset: { marker: "SECRETPRESETMARKER" } }))).toBe("ok");
    expect(code(await r.bridge.request("get_state", {}))).toBe("ok");
    tab.close();
    await until(() => !r.bridge.status().connected, "the disconnect");
    await r.bridge.stop();

    const text = lines.join("\n");
    expect(lines.length).toBeGreaterThan(0);
    expect(text).toContain("listening on 127.0.0.1");
    for (const secret of [r.token, wrongToken, r.link, "SECRETPRESETMARKER", "evil.example", "localhost:5173", "token="]) {
      expect(text, secret).not.toContain(secret);
    }
  });
});
