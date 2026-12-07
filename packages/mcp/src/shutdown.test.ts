import { EventEmitter } from "node:events";
import { createServer } from "node:net";
import { PassThrough } from "node:stream";
import { parseLink } from "@gcc/bridge";
import { afterEach, describe, expect, it } from "vitest";
import { Bridge } from "./bridge/bridge";
import { installShutdown } from "./shutdown";
import { FakeTab } from "./testing/fakeTab";

const ORIGIN = "http://localhost:5173";
let bridge: Bridge | undefined;
let tab: FakeTab | undefined;

afterEach(async () => {
  tab?.close();
  tab = undefined;
  await bridge?.stop();
  bridge = undefined;
});

/** A real listener with a connected fake tab, like a session after live_connect_link and the user pressing Connect. */
async function connectedBridge(): Promise<{ port: number; tab: FakeTab }> {
  bridge = new Bridge({ enabled: true, webUrl: `${ORIGIN}/`, port: 0, allowedOrigins: [ORIGIN], version: "t", log: () => {} });
  const link = parseLink((await bridge.ensureStarted()).link);
  if (!link.ok) throw new Error("bad link");
  tab = new FakeTab();
  const outcome = await tab.connect({ base: `ws://127.0.0.1:${link.port}`, origin: ORIGIN, token: link.token });
  expect(outcome.kind).toBe("welcome");
  return { port: link.port, tab };
}

const portIsFree = (port: number) =>
  new Promise<boolean>((resolve) => {
    const s = createServer();
    s.once("error", () => resolve(false));
    s.listen(port, "127.0.0.1", () => s.close(() => resolve(true)));
  });

const handle = () => ({ closed: 0, close() { this.closed++; return Promise.resolve(); } });

describe("installShutdown", () => {
  for (const event of ["end", "close"] as const) {
    it(`stops the listener (tab closed with 1001, port freed) on its own when stdin emits only '${event}'`, async () => {
      const { port, tab } = await connectedBridge();
      const stdin = new EventEmitter(); // emits exactly one event, so each hook is tested alone
      installShutdown({ stdin, proc: new EventEmitter(), bridge: bridge!, handle: handle(), reraise: () => {} });
      stdin.emit(event);
      expect(await tab.closed()).toBe(1001);
      await bridge!.stop(); // joins a stop already under way
      expect(await portIsFree(port)).toBe(true);
    });
  }

  it("stops the listener when a real flowing stream ends", async () => {
    const { port, tab } = await connectedBridge();
    const stdin = new PassThrough();
    stdin.resume(); // the SDK's stdio transport keeps stdin flowing: 'end' never fires on a stream nobody reads
    installShutdown({ stdin, proc: new EventEmitter(), bridge: bridge!, handle: handle(), reraise: () => {} });
    stdin.end();
    expect(await tab.closed()).toBe(1001);
    await bridge!.stop();
    expect(await portIsFree(port)).toBe(true);
  });

  it("on SIGTERM and SIGINT closes the connection, stops the listener, and only then re-raises the signal", async () => {
    for (const signal of ["SIGTERM", "SIGINT"] as const) {
      const { port, tab: t } = await connectedBridge();
      const proc = new EventEmitter();
      const h = handle();
      const raised: string[] = [];
      let tabClosedBeforeReraise = false;
      installShutdown({
        stdin: new PassThrough(),
        proc,
        bridge: bridge!,
        handle: h,
        reraise: (s) => {
          tabClosedBeforeReraise = bridge!.status().listening === false;
          raised.push(s);
        },
      });
      proc.emit(signal);
      expect(await t.closed()).toBe(1001);
      await until(() => raised.length > 0);
      expect(raised).toEqual([signal]);
      expect(tabClosedBeforeReraise).toBe(true);
      expect(h.closed).toBe(1);
      expect(await portIsFree(port)).toBe(true);
      await bridge!.stop();
      bridge = undefined;
    }
  });

  it("the returned function removes the hooks", () => {
    const stdin = new PassThrough();
    const proc = new EventEmitter();
    const uninstall = installShutdown({ stdin, proc, bridge: { stop: async () => {} }, handle: handle(), reraise: () => {} });
    expect(stdin.listenerCount("end") + stdin.listenerCount("close") + proc.listenerCount("SIGINT") + proc.listenerCount("SIGTERM")).toBe(4);
    uninstall();
    expect(stdin.listenerCount("end") + stdin.listenerCount("close") + proc.listenerCount("SIGINT") + proc.listenerCount("SIGTERM")).toBe(0);
  });
});

async function until(cond: () => boolean): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (!cond()) {
    if (Date.now() > deadline) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 5));
  }
}
