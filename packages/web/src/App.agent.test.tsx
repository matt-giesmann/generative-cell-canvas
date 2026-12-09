import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { buildLink } from "@gcc/bridge";
import { SHIPPED_PRESETS } from "@gcc/core";
import { App } from "./App";
import { createPresetStore, DRAFT_KEY, PRESETS_KEY } from "./storage/presetStore";
import { contextOf } from "./test/fakeCanvas";
import { formulaText, setFormulaText } from "./test/editors";
import { FakeSocket, WELCOME } from "./test/fakeSocket";
import { MemoryStorage } from "./test/memoryStorage";
import { layerTabs, openTab } from "./test/openTab";

const TOKEN = "tok_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123";
const PORT = 4321;
const HASH = `#bridge=${PORT}&token=${TOKEN}`;
const tabs = () => layerTabs().map((t) => t.textContent);
const seed = () => (screen.getByLabelText("Seed") as HTMLInputElement).value;
const preset = (i: number) => JSON.parse(JSON.stringify(SHIPPED_PRESETS[i])) as Record<string, unknown>;
const responses = (s: FakeSocket) => s.sentJson().filter((m) => m.type === "response");

afterEach(() => window.history.replaceState(null, "", "/"));

function mount(opts: { hash?: string; strict?: boolean; mem?: MemoryStorage } = {}) {
  window.history.replaceState(null, "", "/" + (opts.hash ?? ""));
  const mem = opts.mem ?? new MemoryStorage();
  const store = createPresetStore(mem);
  const app = <App store={store} bridgeSocket={FakeSocket.create} />;
  render(opts.strict ? <StrictMode>{app}</StrictMode> : app);
  return { mem, user: userEvent.setup() };
}
async function connect(ctx: ReturnType<typeof mount>) {
  await ctx.user.click(screen.getByRole("button", { name: "Connect" }));
  const socket = FakeSocket.last();
  act(() => {
    socket.open();
    socket.receive(WELCOME);
  });
  await screen.findByText("Agent connected");
  return socket;
}
const send = (s: FakeSocket, id: string, method: string, params: unknown) => act(() => s.receive({ type: "request", id, method, params }));

describe("nothing connects by itself", () => {
  it.each([[false], [true]])("with a link in the address bar (StrictMode: %s): no socket, the hash is gone, a link is ready", (strict) => {
    mount({ hash: HASH, strict });
    expect(FakeSocket.instances).toHaveLength(0);
    expect(window.location.hash).toBe("");
    expect(window.location.href).not.toContain(TOKEN);
    expect(screen.getByText(`A link from an agent is ready (port ${PORT}).`)).toBeTruthy();
    expect(screen.queryByText("Agent connected")).toBeNull();
  });

  it("with no link at all: no socket, Connect disabled", () => {
    mount();
    openTab("Setup");
    expect(FakeSocket.instances).toHaveLength(0);
    expect((screen.getByRole("button", { name: "Connect" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("keeps the path and query when it strips the hash", () => {
    window.history.replaceState(null, "", "/some/page?x=1" + HASH);
    render(<App store={createPresetStore(new MemoryStorage())} bridgeSocket={FakeSocket.create} />);
    expect(window.location.pathname + window.location.search + window.location.hash).toBe("/some/page?x=1");
  });

  it("leaves an unrelated hash alone", () => {
    mount({ hash: "#section" });
    expect(window.location.hash).toBe("#section");
    expect(FakeSocket.instances).toHaveLength(0);
  });

  it("a link pasted into the address bar of an already open page (a hash-only navigation, no reload) is handled like a link on load", async () => {
    const ctx = mount();
    expect(screen.queryByText(`A link from an agent is ready (port ${PORT}).`)).toBeNull();
    act(() => {
      window.history.pushState(null, "", `/${HASH}`);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(window.location.hash).toBe("");
    expect(window.location.href).not.toContain(TOKEN);
    expect(screen.getByText(`A link from an agent is ready (port ${PORT}).`)).toBeTruthy();
    expect(FakeSocket.instances).toHaveLength(0); // still nothing connects until Connect
    await ctx.user.click(screen.getByRole("button", { name: "Connect" }));
    expect(FakeSocket.last().url).toBe(`ws://127.0.0.1:${PORT}/gcc-bridge`);
  });

  it("remounting the panel for a link that arrives later does not give two siblings the same React key", () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      mount();
      act(() => {
        window.history.pushState(null, "", `/${HASH}`);
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      });
      expect(errors.mock.calls.map((c) => String(c[0]))).not.toContainEqual(expect.stringContaining("same key"));
    } finally {
      errors.mockRestore();
    }
  });

  it("a later hash change that is not a bridge link is left alone", () => {
    mount();
    act(() => {
      window.history.pushState(null, "", "/#section");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(window.location.hash).toBe("#section");
  });

  it("strips an unusable bridge hash too and shows why it was not used", () => {
    mount({ hash: "#bridge=0&token=short" });
    expect(window.location.hash).toBe("");
    expect(screen.getByRole("alert").textContent).toMatch(/link/i);
  });

  it("a link made by buildLink works pasted into a page that was opened without one", async () => {
    const ctx = mount();
    openTab("Setup");
    await ctx.user.click(screen.getByLabelText("Link from the agent"));
    await ctx.user.paste(buildLink("http://localhost:5173", PORT, TOKEN));
    expect(FakeSocket.instances).toHaveLength(0);
    await ctx.user.click(screen.getByRole("button", { name: "Connect" }));
    expect(FakeSocket.instances).toHaveLength(1);
  });
});

describe("connecting", () => {
  it("Connect creates exactly one socket to ws://127.0.0.1:PORT/gcc-bridge and sends the hello; the badge shows after the welcome", async () => {
    const ctx = mount({ hash: HASH });
    await ctx.user.click(screen.getByRole("button", { name: "Connect" }));
    expect(FakeSocket.instances).toHaveLength(1);
    const socket = FakeSocket.last();
    expect(socket.url).toBe(`ws://127.0.0.1:${PORT}/gcc-bridge`);
    expect(screen.getByText("Connecting...")).toBeTruthy();
    act(() => socket.open());
    expect(socket.sentJson()[0]).toMatchObject({ type: "hello", protocol: 1, token: TOKEN });
    expect(screen.queryByText("Agent connected")).toBeNull();
    act(() => socket.receive(WELCOME));
    expect(await screen.findByText("Agent connected")).toBeTruthy();
    expect(FakeSocket.instances).toHaveLength(1);
  });

  it("shows the reason when the token is refused, and the link can be used again", async () => {
    const ctx = mount({ hash: HASH });
    await ctx.user.click(screen.getByRole("button", { name: "Connect" }));
    act(() => {
      FakeSocket.last().open();
      FakeSocket.last().serverClose(4401);
    });
    expect(await screen.findByText(/token was refused/)).toBeTruthy();
    await ctx.user.click(screen.getByRole("button", { name: "Connect" }));
    expect(FakeSocket.instances).toHaveLength(2);
  });
});

describe("an agent at work", () => {
  it("set_preset with a shipped preset changes the canvas, the Seed field and the layer tabs", async () => {
    const ctx = mount({ hash: HASH });
    const socket = await connect(ctx);
    openTab("Gen config");
    const canvas = document.querySelector("canvas") as HTMLCanvasElement;
    const before = { fills: contextOf(canvas).fill.mock.calls.length, seed: seed(), tabs: tabs() };
    const target = SHIPPED_PRESETS[3];
    send(socket, "r1", "set_preset", { preset: preset(3) });
    await waitFor(() => expect(responses(socket)).toHaveLength(1));
    expect(responses(socket)[0]).toMatchObject({ id: "r1", ok: true, result: { revision: 1 } });
    expect(seed()).toBe(String(target.seed));
    expect(tabs()).toHaveLength(target.layers.length);
    expect(tabs()).not.toEqual(before.tabs);
    await waitFor(() => expect(contextOf(canvas).fill.mock.calls.length).toBeGreaterThan(before.fills));
  });

  it("get_state reports what the user typed", async () => {
    const ctx = mount({ hash: HASH });
    const socket = await connect(ctx);
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "31" } });
    send(socket, "r1", "get_state", {});
    await waitFor(() => expect(responses(socket)).toHaveLength(1));
    expect(responses(socket)[0]).toMatchObject({ ok: true, result: { preset: { seed: 31 }, paused: false } });
  });

  it("Undo agent changes puts the previous scene back and the button goes away", async () => {
    const ctx = mount({ hash: HASH });
    const socket = await connect(ctx);
    openTab("Gen config");
    const before = { seed: seed(), tabs: tabs() };
    send(socket, "r1", "set_preset", { preset: preset(3) });
    await ctx.user.click(await screen.findByRole("button", { name: "Undo agent changes" }));
    expect(seed()).toBe(before.seed);
    expect(tabs()).toEqual(before.tabs);
    expect(screen.queryByRole("button", { name: "Undo agent changes" })).toBeNull();
  });

  it("keeps unapplied Scene JSON text the user is typing when the agent changes the scene, and says the scene changed; undo keeps it too", async () => {
    const ctx = mount({ hash: HASH });
    const socket = await connect(ctx);
    const json = () => screen.getByLabelText("Scene JSON") as HTMLTextAreaElement;
    fireEvent.change(json(), { target: { value: '{ "my": "unfinished' } });
    send(socket, "r1", "set_preset", { preset: preset(3) });
    await screen.findByRole("button", { name: "Undo agent changes" });
    expect(json().value).toBe('{ "my": "unfinished');
    expect(screen.getByText(/The scene has changed since you started editing this JSON/)).toBeTruthy();
    await ctx.user.click(screen.getByRole("button", { name: "Undo agent changes" }));
    expect(json().value).toBe('{ "my": "unfinished');
  });

  it("with no draft the Scene JSON follows the agent's change and the undo", async () => {
    const ctx = mount({ hash: HASH });
    const socket = await connect(ctx);
    const layersInJson = () => JSON.parse((screen.getByLabelText("Scene JSON") as HTMLTextAreaElement).value).layers.length as number;
    const before = layersInJson();
    send(socket, "r1", "set_preset", { preset: preset(3) });
    await screen.findByRole("button", { name: "Undo agent changes" });
    expect(layersInJson()).toBe(SHIPPED_PRESETS[3].layers.length);
    await ctx.user.click(screen.getByRole("button", { name: "Undo agent changes" }));
    expect(layersInJson()).toBe(before);
  });

  it("typing in the Seed field after a push removes the Undo button", async () => {
    const ctx = mount({ hash: HASH });
    const socket = await connect(ctx);
    send(socket, "r1", "set_preset", { preset: preset(3) });
    await screen.findByRole("button", { name: "Undo agent changes" });
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "5" } });
    expect(screen.queryByRole("button", { name: "Undo agent changes" })).toBeNull();
  });

  it("while paused, set_preset gets an error reply and the scene is unchanged; reads still work", async () => {
    const ctx = mount({ hash: HASH });
    const socket = await connect(ctx);
    openTab("Gen config");
    const before = { seed: seed(), tabs: tabs() };
    openTab("Setup");
    await ctx.user.click(screen.getByRole("button", { name: "Pause" }));
    expect(screen.getByText("Agent connected (paused)")).toBeTruthy();
    send(socket, "r1", "set_preset", { preset: preset(3) });
    await waitFor(() => expect(responses(socket)).toHaveLength(1));
    expect(responses(socket)[0]).toMatchObject({ ok: false, error: { code: "paused" } });
    expect(seed()).toBe(before.seed);
    openTab("Gen config");
    expect(tabs()).toEqual(before.tabs);
    openTab("Setup");
    send(socket, "r2", "get_state", {});
    await waitFor(() => expect(responses(socket)).toHaveLength(2));
    expect(responses(socket)[1]).toMatchObject({ ok: true, result: { paused: true } });
    await ctx.user.click(screen.getByRole("button", { name: "Resume" }));
    send(socket, "r3", "set_preset", { preset: preset(3) });
    await waitFor(() => expect(responses(socket)).toHaveLength(3));
    expect(responses(socket)[2]).toMatchObject({ ok: true });
  });

  it("Disconnect closes the socket with 1000 and the badge disappears", async () => {
    const ctx = mount({ hash: HASH });
    const socket = await connect(ctx);
    await ctx.user.click(screen.getByRole("button", { name: "Disconnect" }));
    expect(socket.closed?.code).toBe(1000);
    expect(screen.queryByText("Agent connected")).toBeNull();
    expect(screen.queryByRole("button", { name: "Disconnect" })).toBeNull();
    // the same link works again, with an explicit Connect
    await ctx.user.click(screen.getByRole("button", { name: "Connect" }));
    expect(FakeSocket.instances).toHaveLength(2);
  });

  it("the badge sits above the picture, the panel with the controls", async () => {
    const ctx = mount({ hash: HASH });
    await connect(ctx);
    const main = screen.getByRole("main");
    expect(within(main).getByText("Agent connected")).toBeTruthy();
    // in the render bar, above the picture
    const badge = screen.getByRole("region", { name: "Agent connection" });
    expect(within(screen.getByTestId("render-bar")).getByText("Agent connected")).toBeTruthy();
    expect(badge.compareDocumentPosition(screen.getByLabelText("Generated image")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(screen.getByRole("complementary")).getByRole("heading", { name: "Agent link" })).toBeTruthy();
  });
});

const edit = (socket: FakeSocket, id: string, edits: unknown[], baseRevision?: number) =>
  send(socket, id, "apply_edits", { edits, ...(baseRevision !== undefined ? { baseRevision } : {}) });
const selectedTab = () => layerTabs().findIndex((t) => t.getAttribute("aria-selected") === "true");
const lastChange = () => screen.queryByText(/^Last change:/)?.textContent ?? null;

describe("live edits (apply_edits)", () => {
  it("one batch changes a formula field, the Seed field and a slider, and the reply carries the new revision", async () => {
    const ctx = mount({ hash: HASH });
    const socket = await connect(ctx);
    edit(socket, "r1", [
      { op: "setFormula", layer: 0, property: "size", formula: "0.25" },
      { op: "setSeed", seed: 77 },
      { op: "addSlider", name: "k", min: 0, max: 2, value: 1 },
      { op: "setSlider", name: "k", value: 1.5 },
    ]);
    await waitFor(() => expect(responses(socket)).toHaveLength(1));
    expect(responses(socket)[0]).toMatchObject({ id: "r1", ok: true, result: { revision: 1, applied: 4, frame: { ok: true } } });
    expect(seed()).toBe("77");
    expect(formulaText(screen.getByLabelText("size"))).toBe("0.25");
    expect((screen.getByLabelText("k value") as HTMLInputElement).value).toBe("1.5");
    expect(lastChange()).toBe("Last change: 4 edits: layer 1 size, seed, add slider k, slider k");
  });

  it("does not move the user's selected layer tab when the agent adds a layer in front of it", async () => {
    const ctx = mount({ hash: HASH });
    const socket = await connect(ctx);
    openTab("Gen config");
    await ctx.user.click(layerTabs()[1]);
    const before = selectedTab();
    expect(before).toBe(1);
    const count = tabs().length;
    edit(socket, "r1", [{ op: "addLayer", at: 0, shape: "circle" }]);
    await waitFor(() => expect(tabs()).toHaveLength(count + 1));
    expect(selectedTab()).toBe(before + 1); // still the SAME layer, which moved one place
  });

  it("a formula that does not compile is applied: the reply carries the error and the layer tab shows its error dot", async () => {
    const ctx = mount({ hash: HASH });
    const socket = await connect(ctx);
    openTab("Gen config");
    edit(socket, "r1", [{ op: "setFormula", layer: 1, property: "size", formula: "nope(" }]);
    await waitFor(() => expect(responses(socket)).toHaveLength(1));
    expect(responses(socket)[0]).toMatchObject({ ok: true, result: { applied: 1, frame: { ok: false, layerIndex: 1, property: "size" } } });
    await waitFor(() => expect(layerTabs()[1].querySelector("[data-testid=layer-error-marker]")).not.toBeNull());
  });

  it("an invalid operation gets an error reply that names the operation, and the scene is unchanged", async () => {
    const ctx = mount({ hash: HASH });
    const socket = await connect(ctx);
    edit(socket, "r1", [{ op: "setSeed", seed: 5 }, { op: "setFormula", layer: 9, property: "size", formula: "1" }]);
    await waitFor(() => expect(responses(socket)).toHaveLength(1));
    expect(responses(socket)[0]).toMatchObject({ ok: false, error: { code: "invalid_edit" } });
    expect((responses(socket)[0] as { error: { message: string } }).error.message).toMatch(/^Operation 2 of 2 \(setFormula\): layer 9 does not exist/);
    expect(seed()).toBe("1");
    expect(screen.queryByRole("button", { name: "Undo agent changes" })).toBeNull();
  });

  it("Undo agent changes reverts a whole run of two requests with one click", async () => {
    const ctx = mount({ hash: HASH });
    const socket = await connect(ctx);
    openTab("Gen config");
    const before = { seed: seed(), size: formulaText(screen.getByLabelText("size")), tabs: tabs() };
    edit(socket, "r1", [{ op: "setSeed", seed: 11 }]);
    await waitFor(() => expect(responses(socket)).toHaveLength(1));
    edit(socket, "r2", [{ op: "setFormula", layer: 0, property: "size", formula: "0.1" }, { op: "addLayer" }]);
    await waitFor(() => expect(responses(socket)).toHaveLength(2));
    expect(seed()).toBe("11");
    await ctx.user.click(screen.getByRole("button", { name: "Undo agent changes" }));
    expect(seed()).toBe(before.seed);
    expect(formulaText(screen.getByLabelText("size"))).toBe(before.size);
    expect(tabs()).toEqual(before.tabs);
    expect(screen.queryByRole("button", { name: "Undo agent changes" })).toBeNull();
  });

  it("a keystroke by the user between two requests makes the second one, with the old baseRevision, fail and leaves the user's text", async () => {
    const ctx = mount({ hash: HASH });
    const socket = await connect(ctx);
    edit(socket, "r1", [{ op: "setSeed", seed: 11 }]);
    await waitFor(() => expect(responses(socket)).toHaveLength(1));
    const revision = (responses(socket)[0] as unknown as { result: { revision: number } }).result.revision;
    setFormulaText(screen.getByLabelText("size"), "0.9");
    edit(socket, "r2", [{ op: "setFormula", layer: 0, property: "size", formula: "0.1" }], revision);
    await waitFor(() => expect(responses(socket)).toHaveLength(2));
    expect(responses(socket)[1]).toMatchObject({ ok: false, error: { code: "stale_revision", data: { currentRevision: revision + 1 } } });
    expect(formulaText(screen.getByLabelText("size"))).toBe("0.9");
    expect(screen.queryByRole("button", { name: "Undo agent changes" })).toBeNull(); // the user edited after the agent
  });

  it("while paused an apply_edits batch is refused and nothing changes", async () => {
    const ctx = mount({ hash: HASH });
    const socket = await connect(ctx);
    await ctx.user.click(screen.getByRole("button", { name: "Pause" }));
    edit(socket, "r1", [{ op: "setSeed", seed: 11 }]);
    await waitFor(() => expect(responses(socket)).toHaveLength(1));
    expect(responses(socket)[0]).toMatchObject({ ok: false, error: { code: "paused" } });
    expect(seed()).toBe("1");
  });

  it("the saved presets are not touched by an edit batch; the draft follows it", async () => {
    const mem = new MemoryStorage();
    createPresetStore(mem).save({ ...SHIPPED_PRESETS[2], name: "Mine" });
    const savedBefore = mem.data.get(PRESETS_KEY);
    const ctx = mount({ hash: HASH, mem });
    const socket = await connect(ctx);
    edit(socket, "r1", [{ op: "setSeed", seed: 4242 }]);
    await screen.findByRole("button", { name: "Undo agent changes" });
    expect(mem.data.get(PRESETS_KEY)).toBe(savedBefore);
    await waitFor(() => expect(JSON.parse(mem.data.get(DRAFT_KEY) ?? "{}").seed).toBe(4242));
  });
});

describe("what stays untouched", () => {
  it("the token appears nowhere: not in localStorage, not in the page text, not in the address bar", async () => {
    const ctx = mount({ hash: HASH });
    expect(document.body.textContent).not.toContain(TOKEN); // while the link is only "ready"
    const socket = await connect(ctx);
    send(socket, "r1", "set_preset", { preset: preset(3) });
    await screen.findByRole("button", { name: "Undo agent changes" });
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i)!;
      expect(key).not.toContain(TOKEN);
      expect(window.localStorage.getItem(key)).not.toContain(TOKEN);
    }
    for (const [key, value] of ctx.mem.data) {
      expect(key).not.toContain(TOKEN);
      expect(value).not.toContain(TOKEN);
    }
    expect(window.sessionStorage.length).toBe(0);
    expect(document.body.textContent).not.toContain(TOKEN);
    expect(document.body.innerHTML).not.toContain(TOKEN);
    expect(window.location.href).not.toContain(TOKEN);
  });

  it("the saved presets are not touched by a push; the draft is written like for an edit", async () => {
    const mem = new MemoryStorage();
    createPresetStore(mem).save({ ...SHIPPED_PRESETS[2], name: "Mine" });
    const savedBefore = mem.data.get(PRESETS_KEY);
    expect(savedBefore).toBeTruthy();
    const ctx = mount({ hash: HASH, mem });
    const socket = await connect(ctx);
    send(socket, "r1", "set_preset", { preset: preset(3) });
    await screen.findByRole("button", { name: "Undo agent changes" });
    expect(mem.data.get(PRESETS_KEY)).toBe(savedBefore);
    await waitFor(() => expect(JSON.parse(mem.data.get(DRAFT_KEY) ?? "{}").seed).toBe(SHIPPED_PRESETS[3].seed));
  });

  it("the Presets panel name field is not changed by a push", async () => {
    const ctx = mount({ hash: HASH });
    const socket = await connect(ctx);
    fireEvent.change(screen.getByLabelText("Preset name"), { target: { value: "Keep me" } });
    send(socket, "r1", "set_preset", { preset: { ...preset(3), name: "Agent name" } });
    await screen.findByRole("button", { name: "Undo agent changes" });
    expect((screen.getByLabelText("Preset name") as HTMLInputElement).value).toBe("Keep me");
  });
});

describe("agentEnabled={false} (agent options hidden)", () => {
  const renderOff = (hash = "") => {
    window.history.replaceState(null, "", "/" + hash);
    return render(<App store={createPresetStore(new MemoryStorage())} bridgeSocket={FakeSocket.create} agentEnabled={false} />);
  };

  it("shows no Agent link panel and no Agent connection region", () => {
    renderOff();
    expect(screen.queryByRole("heading", { name: "Agent link" })).toBeNull();
    expect(screen.queryByText("Agent link")).toBeNull();
    expect(screen.queryByRole("region", { name: "Agent connection" })).toBeNull();
    expect(screen.queryByLabelText("Agent connection")).toBeNull();
  });

  it("leaves a bridge link in the address bar and opens no socket", () => {
    renderOff(HASH);
    expect(window.location.hash).toBe(HASH);
    expect(FakeSocket.instances).toHaveLength(0);
  });

  it("ignores a link pasted into an already open page", () => {
    renderOff();
    act(() => {
      window.history.pushState(null, "", `/${HASH}`);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(window.location.hash).toBe(HASH);
    expect(FakeSocket.instances).toHaveLength(0);
  });
});
