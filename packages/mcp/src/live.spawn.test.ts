import { createServer, connect as tcpConnect } from "node:net";
import { parseLink } from "@gcc/bridge";
import { findShippedPreset, readPngHeader } from "@gcc/node";
import { afterEach, describe, expect, it } from "vitest";
import { FakeTab, ReplyError } from "./testing/fakeTab";
import { type Connected, connect, rawSession, type RawSession } from "./testing/helpers";

/** End to end: the BUILT server over stdio, with a `FakeTab` standing in for the browser. */

const DEFAULT_ORIGIN = "http://localhost:5173";
const initialize = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "raw", version: "0" } } };

type Reply = { isError?: boolean; content: Array<{ type: string; text?: string; data?: string; mimeType?: string }>; structuredContent?: Record<string, unknown> };

let running: Connected | undefined;
let session: RawSession | undefined;
const tabs: FakeTab[] = [];

afterEach(async () => {
  for (const t of tabs.splice(0)) t.close();
  await running?.close().catch(() => undefined);
  running = undefined;
  session?.kill();
  session = undefined;
});

const newTab = () => {
  const t = new FakeTab();
  tabs.push(t);
  return t;
};

async function call(c: Connected, name: string, args: Record<string, unknown> = {}): Promise<Reply> {
  return (await c.client.callTool({ name, arguments: args })) as unknown as Reply;
}

const text = (r: Reply) => r.content.map((b) => b.text ?? "").join("\n");

/** Start the server, call live_connect_link, return what a tab needs. */
async function start(opts: { args?: string[]; env?: Record<string, string> } = {}) {
  running = await connect(opts);
  const c = running;
  const first = await call(c, "live_connect_link");
  const sc = first.structuredContent as { link: string; port: number };
  const parsed = parseLink(sc.link);
  if (!parsed.ok) throw new Error(`bad link: ${sc.link}`);
  return { c, first, link: sc.link, port: sc.port, token: parsed.token, base: `ws://127.0.0.1:${sc.port}` };
}

const portFree = (port: number) =>
  new Promise<boolean>((resolveFree) => {
    const probe = createServer();
    probe.once("error", () => resolveFree(false));
    probe.listen(port, "127.0.0.1", () => probe.close(() => resolveFree(true)));
  });

const portAccepts = (port: number) =>
  new Promise<boolean>((resolveOpen) => {
    const sock = tcpConnect({ port, host: "127.0.0.1" });
    sock.once("connect", () => {
      sock.destroy();
      resolveOpen(true);
    });
    sock.once("error", () => resolveOpen(false));
  });

const until = async (cond: () => boolean | Promise<boolean>, ms = 10_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await cond()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error("condition not met in time");
};

describe("live link, built server, fake tab", () => {
  it("1. live_connect_link: a parseable link on the web URL, an open loopback port, thirteen tools, no secret in stderr", async () => {
    const { c, link, port, token } = await start({ args: ["--bridge-port", "0"] });
    expect(link.startsWith("http://localhost:5173/#bridge=")).toBe(true);
    expect(await portAccepts(port)).toBe(true);
    expect((await c.client.listTools()).tools).toHaveLength(13);
    expect(c.stderr()).toContain("listening");
    expect(c.stderr()).not.toContain(token);
    expect(c.stderr()).not.toContain(link);
  });

  it("2. lazy start: nothing listens before live_connect_link; a second call returns the same link", async () => {
    running = await connect();
    const c = running;
    const r = await call(c, "live_get_state");
    expect(r.isError).toBe(true);
    expect(text(r)).toContain("live_connect_link");
    expect(c.stderr()).not.toContain("listening");
    const a = await call(c, "live_connect_link");
    expect(c.stderr()).toContain("listening");
    const b = await call(c, "live_connect_link");
    expect((b.structuredContent as { link: string }).link).toBe((a.structuredContent as { link: string }).link);
  });

  it("3. full session: state, screenshot, set_preset (with and without baseRevision), stale reply", async () => {
    const { c, port, token, base } = await start();
    const tab = newTab();
    tab.onRequest("get_state", () => ({
      revision: 3,
      paused: false,
      name: null,
      preset: { name: "scripted" },
      presetErrors: [],
      frame: { ok: true, cols: 2, rows: 2, cellLayers: 4, warnings: [] },
      pending: false,
      undoAvailable: false,
    }));
    expect((await tab.connect({ base, origin: DEFAULT_ORIGIN, token })).kind).toBe("welcome");
    expect(port).toBeGreaterThan(0);

    const state = await call(c, "live_get_state");
    expect(state.isError).toBeFalsy();
    expect(state.structuredContent).toMatchObject({ revision: 3, preset: { name: "scripted" } });

    const shot = await call(c, "live_screenshot", { width: 64 });
    expect(shot.isError).toBeFalsy();
    const image = shot.content.find((b) => b.type === "image")!;
    const header = readPngHeader(Buffer.from(image.data!, "base64"));
    expect(header).toMatchObject({ width: 64 });

    const set = await call(c, "live_set_preset", { shipped: "noise-field" });
    expect(set.isError).toBeFalsy();
    const setCall = tab.received().filter((r) => r.method === "set_preset")[0];
    const shipped = findShippedPreset("noise-field");
    expect(shipped).toBeTruthy();
    expect((setCall.params as { preset: { name: string } }).preset.name).toBe(shipped!.preset.name);
    expect(setCall.params).not.toHaveProperty("baseRevision");

    await call(c, "live_set_preset", { shipped: "noise-field", baseRevision: 3 });
    expect(tab.received().filter((r) => r.method === "set_preset")[1].params).toMatchObject({ baseRevision: 3 });

    tab.onRequest("set_preset", () => new ReplyError({ code: "stale_revision", message: "stale", data: { currentRevision: 7 } }));
    const stale = await call(c, "live_set_preset", { shipped: "noise-field", baseRevision: 3 });
    expect(stale.isError).toBe(true);
    expect(text(stale)).toContain("changed since");
    expect(text(stale)).toContain("revision 7");
  });

  it("4. wrong token, wrong origin, missing origin: refused; the tools still say no tab", async () => {
    const { c, token, base } = await start();
    const wrongToken = await newTab().connect({ base, origin: DEFAULT_ORIGIN, token: `${token}x` });
    expect(wrongToken).toEqual({ kind: "closed", code: 4401 });
    expect(await newTab().connect({ base, origin: "http://evil.example", token })).toEqual({ kind: "refused", status: 403 });
    expect(await newTab().connect({ base, token })).toEqual({ kind: "refused", status: 403 });
    expect(await newTab().connect({ base, origin: "null", token })).toEqual({ kind: "refused", status: 403 });
    const r = await call(c, "live_get_state");
    expect(r.isError).toBe(true);
    expect(text(r)).toContain("No browser tab is connected");
  });

  it("5. a second tab is refused with 4409; the first keeps working; after it leaves the second can connect", async () => {
    const { c, token, base } = await start();
    const first = newTab();
    const second = newTab();
    expect((await first.connect({ base, origin: DEFAULT_ORIGIN, token })).kind).toBe("welcome");
    expect(await second.connect({ base, origin: DEFAULT_ORIGIN, token })).toEqual({ kind: "closed", code: 4409 });
    expect((await call(c, "live_get_state")).isError).toBeFalsy();
    first.close();
    await until(async () => (await call(c, "live_get_state")).isError === true);
    expect(text(await call(c, "live_get_state"))).toContain("No browser tab is connected");
    const third = newTab();
    expect((await third.connect({ base, origin: DEFAULT_ORIGIN, token })).kind).toBe("welcome");
    expect((await call(c, "live_get_state")).isError).toBeFalsy();
  });

  it("6. renew: true closes the old tab with 4410, the old token is refused, the new link works", async () => {
    const { c, token, base } = await start();
    const old = newTab();
    expect((await old.connect({ base, origin: DEFAULT_ORIGIN, token })).kind).toBe("welcome");
    const renewed = await call(c, "live_connect_link", { renew: true });
    const next = parseLink((renewed.structuredContent as { link: string }).link);
    expect(next.ok).toBe(true);
    if (!next.ok) return;
    expect(await old.closed()).toBe(4410);
    expect(next.token).not.toBe(token);
    expect(await newTab().connect({ base, origin: DEFAULT_ORIGIN, token })).toEqual({ kind: "closed", code: 4401 });
    const fresh = newTab();
    expect((await fresh.connect({ base, origin: DEFAULT_ORIGIN, token: next.token })).kind).toBe("welcome");
  });

  it("7. --no-live: switched off, no listener", async () => {
    running = await connect({ args: ["--no-live"] });
    const r = await call(running, "live_connect_link");
    expect(r.isError).toBe(true);
    expect(text(r)).toContain("--no-live");
    expect(running.stderr()).not.toContain("listening");
  });

  it("8. --web-url, --allow-origin and GCC_WEB_URL decide the link and the accepted origins", async () => {
    const a = await start({ args: ["--web-url", "http://localhost:5199", "--allow-origin", "http://127.0.0.1:5199"] });
    expect(a.link.startsWith("http://localhost:5199/#bridge=")).toBe(true);
    expect((await newTab().connect({ base: a.base, origin: "http://localhost:5199", token: a.token })).kind).toBe("welcome");
    // the default origin is no longer allowed (the single tab slot is taken, but the origin check comes first)
    expect(await newTab().connect({ base: a.base, origin: DEFAULT_ORIGIN, token: a.token })).toEqual({ kind: "refused", status: 403 });
    expect(await newTab().connect({ base: a.base, origin: "http://127.0.0.1:5199", token: a.token })).toEqual({ kind: "closed", code: 4409 });
    await a.c.close();
    running = undefined;

    const b = await start({ env: { GCC_WEB_URL: "http://localhost:5201" } });
    expect(b.link.startsWith("http://localhost:5201/#bridge=")).toBe(true);
    await b.c.close();
    running = undefined;

    const c2 = await start({ args: ["--web-url", "http://localhost:5199"], env: { GCC_WEB_URL: "http://localhost:5201" } });
    expect(c2.link.startsWith("http://localhost:5199/#bridge=")).toBe(true);
  });

  it("9. shutdown: stdin EOF closes the tab (1001), frees the port, exits 0 quickly; also with the listener but no tab", async () => {
    for (const withTab of [true, false]) {
      const s = rawSession();
      session = s;
      s.send(initialize);
      await s.response(1);
      s.send({ jsonrpc: "2.0", method: "notifications/initialized" });
      s.send({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "live_connect_link", arguments: {} } });
      const sc = ((await s.response(2)).result as { structuredContent: { link: string; port: number } }).structuredContent;
      const parsed = parseLink(sc.link);
      if (!parsed.ok) throw new Error("bad link");
      const tab = newTab();
      if (withTab) expect((await tab.connect({ base: `ws://127.0.0.1:${sc.port}`, origin: DEFAULT_ORIGIN, token: parsed.token })).kind).toBe("welcome");
      const started = Date.now();
      const exit = s.end();
      const guard = new Promise<number>((resolve) => setTimeout(() => resolve(-999), 5000));
      if (withTab) expect(await Promise.race([tab.closed(), guard])).toBe(1001);
      expect(await Promise.race([exit, guard])).toBe(0);
      expect(Date.now() - started).toBeLessThan(2500);
      expect(await portAccepts(sc.port)).toBe(false);
      expect(await portFree(sc.port)).toBe(true);
      session = undefined;
    }
  });

  it("10. stdout stays JSON-RPC in a live session with a wrong-token attempt and a served request", async () => {
    const s = rawSession();
    session = s;
    s.send(initialize);
    await s.response(1);
    s.send({ jsonrpc: "2.0", method: "notifications/initialized" });
    s.send({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "live_connect_link", arguments: {} } });
    const sc = ((await s.response(2)).result as { structuredContent: { link: string; port: number } }).structuredContent;
    const parsed = parseLink(sc.link);
    if (!parsed.ok) throw new Error("bad link");
    const base = `ws://127.0.0.1:${sc.port}`;
    expect(await newTab().connect({ base, origin: DEFAULT_ORIGIN, token: "wrong-token-wrong-token" })).toEqual({ kind: "closed", code: 4401 });
    const good = newTab();
    expect((await good.connect({ base, origin: DEFAULT_ORIGIN, token: parsed.token })).kind).toBe("welcome");
    s.send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "live_get_state", arguments: {} } });
    await s.response(3);
    expect(s.lines().length).toBeGreaterThanOrEqual(3);
    for (const line of s.lines()) expect((JSON.parse(line) as { jsonrpc?: string }).jsonrpc).toBe("2.0");
    expect(s.stderr()).not.toContain(parsed.token);
    expect(s.stderr()).not.toContain("wrong-token-wrong-token");
  });

  it("11. oversized and garbage screenshot replies are refused and the server keeps serving", async () => {
    const { c, token, base } = await start();
    const tab = newTab();
    expect((await tab.connect({ base, origin: DEFAULT_ORIGIN, token })).kind).toBe("welcome");

    const big = Buffer.alloc(2_000_001, 1);
    tab.onRequest("screenshot", () => ({ mimeType: "image/png", data: big.toString("base64"), width: 64, height: 64, bytes: big.length, revision: 0 }));
    const tooBig = await call(c, "live_screenshot");
    expect(tooBig.isError).toBe(true);
    expect(tooBig.content.some((b) => b.type === "image")).toBe(false);

    const garbage = Buffer.from("this is not a png at all, just text");
    tab.onRequest("screenshot", () => ({ mimeType: "image/png", data: garbage.toString("base64"), width: 64, height: 64, bytes: garbage.length, revision: 0 }));
    const notPng = await call(c, "live_screenshot");
    expect(notPng.isError).toBe(true);
    expect(text(notPng)).toContain("not a valid PNG");

    expect((await call(c, "live_get_state")).isError).toBeFalsy();
  });

  it("12. a slow tab does not block an unrelated tool call (the event loop is free)", async () => {
    const { c, token, base } = await start();
    const tab = newTab();
    tab.onRequest("get_state", async () => {
      await new Promise((r) => setTimeout(r, 400));
      return { revision: 0, paused: false, name: null, preset: null, presetErrors: ["slow"], frame: { ok: true, cols: 1, rows: 1, cellLayers: 1, warnings: [] }, pending: false, undoAvailable: false };
    });
    expect((await tab.connect({ base, origin: DEFAULT_ORIGIN, token })).kind).toBe("welcome");
    const slow = call(c, "live_get_state");
    const t0 = Date.now();
    const quick = await call(c, "list_shipped_presets");
    const quickMs = Date.now() - t0;
    expect(quick.isError).toBeFalsy();
    expect(quickMs).toBeLessThan(350);
    expect((await slow).isError).toBeFalsy();
  });
  it("13. apply_edits: the scripted tab reply reaches the agent, a revision conflict is told, and 101 edits are refused at the MCP boundary without the tab seeing anything", async () => {
    const { c, token, base } = await start();
    const tab = newTab();
    tab.onRequest("apply_edits", () => ({ revision: 5, applied: 2, warnings: [], frame: { ok: true, cols: 2, rows: 2, cellLayers: 4, warnings: [] } }));
    expect((await tab.connect({ base, origin: DEFAULT_ORIGIN, token })).kind).toBe("welcome");

    const edits = [{ op: "setFormula", layer: 0, property: "size", formula: "0.4" }, { op: "setSeed", seed: 7 }];
    const ok = await call(c, "live_apply_edits", { edits, baseRevision: 4 });
    expect(ok.isError).toBeFalsy();
    expect(text(ok)).toContain("Applied 2 edits. Revision 5.");
    expect(ok.structuredContent).toMatchObject({ revision: 5, applied: 2, frame: { ok: true } });
    expect(tab.received().filter((r) => r.method === "apply_edits")).toHaveLength(1);
    expect(tab.received()[0].params).toEqual({ edits, baseRevision: 4 });

    tab.onRequest("apply_edits", () => new ReplyError({ code: "invalid_edit", message: "Operation 1 of 2 (setFormula): layer 9 does not exist; the scene has 2 layers (0 to 1)" }));
    const bad = await call(c, "live_apply_edits", { edits });
    expect(bad.isError).toBe(true);
    expect(text(bad)).toBe("Nothing was applied. Operation 1 of 2 (setFormula): layer 9 does not exist; the scene has 2 layers (0 to 1)");

    const before = tab.received().length;
    const tooMany = await call(c, "live_apply_edits", { edits: Array.from({ length: 101 }, (_, i) => ({ op: "setSeed", seed: i })) });
    expect(tooMany.isError).toBe(true);
    expect(text(tooMany)).toMatch(/edits|100/);
    expect(tab.received()).toHaveLength(before);
  });
});
