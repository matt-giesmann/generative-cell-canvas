import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import { BRIDGE_LIMITS, describeEditOp, EDIT_OPS, parseLink } from "@gcc/bridge";
import { exportSize, PRESET_LIMITS, renderSceneToSvg, serializePreset } from "@gcc/core";
import { findShippedPreset, listShippedPresets, parsePresetText, readPngHeader } from "@gcc/node";
import { closeTo, decodePng, evaluateDirect, hslToRgb, makePreset, pixelAt } from "@gcc/node/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FakeTab } from "./testing/fakeTab";
import { type Connected, connect, makeTempDir, MCP_PATH, rawSession } from "./testing/helpers";
import { VERSION } from "./version";

type Block = { type: string; text?: string; data?: string; mimeType?: string };
const blocks = (r: { content?: unknown }) => (r.content ?? []) as Block[];
const textOf = (r: { content?: unknown }) => blocks(r).filter((b) => b.type === "text").map((b) => b.text).join("\n");
const asObject = (p: ReturnType<typeof makePreset>) => JSON.parse(serializePreset(p)) as Record<string, unknown>;

/** What tools/list may cost in total: the answer is paid for in every chat that uses this server. History: 19,905 bytes with eleven tools; 27,096 with live_apply_edits, the equation operations and the shape lists repeated in the guide; the guide text is now a short pointer to get_formula_reference (the skeleton moved to the server instructions) and other repeated sentences are trimmed, which measured 23,985 bytes (budget 26,000, about 2,000 bytes of room); the three polygon operations and their limits then took about 1,500 bytes of that; setLayerHidden took 249 more (25,552 to 25,801); the path field of addPolygon and setPolygon took 137 more (to 25,938). The edit operations are now documented by get_edit_reference instead of in the live_apply_edits schema (loose schema: op plus any fields), which measured 21,199 bytes (live_apply_edits 8,532 to 2,567, the new tool 1,225): each new op now costs about its name. The guide operations and the guide limit then went in while the duplicate op-name list left the live_apply_edits description, which measured 21,061 bytes. */
const TOOLS_LIST_BUDGET_BYTES = 21_750;
/** get_edit_reference is paid for only when used; its whole answer (text and structured copy, all ops) measured 5,913 bytes, and 7,041 with the three guide operations. */
const EDIT_REFERENCE_BUDGET_BYTES = 7_200;

let running: Connected | undefined;
let temp: string | undefined;
beforeEach(async () => {
  temp = await makeTempDir();
});
afterEach(async () => {
  await running?.close();
  running = undefined;
  if (temp) await rm(temp, { recursive: true, force: true });
});

describe("the built bundle", () => {
  it("is one ESM file with a node shebang; the SDK and the native canvas are not inside it", () => {
    const source = readFileSync(MCP_PATH, "utf8");
    expect(source.startsWith("#!/usr/bin/env node\n")).toBe(true);
    expect(source.lastIndexOf("#!")).toBe(0);
    expect(source).toContain("@modelcontextprotocol/server/stdio");
    // ws stays external like the SDK: imported from node_modules at run time, not inlined
    expect(source).toMatch(/from\s+["']ws["']/);
    expect(source).not.toContain("class WebSocketServer");
  });

  it("says in its ready line whether the live link is on (and opens no port until asked) or off, and exits when stdin closes", async () => {
    for (const [args, expected] of [[[], "live link is on (starts when asked)"], [["--no-live"], "live link is off (--no-live)"]] as const) {
      const s = rawSession({ args: [...args] });
      s.send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "raw", version: "0" } } });
      await s.response(1);
      expect(s.stderr()).toContain(expected);
      expect(s.stderr()).not.toContain("listening on");
      expect(await s.end()).toBe(0);
    }
  });

  it("prints its version and usage and exits 0 without serving", () => {
    const v = spawnSync(process.execPath, [MCP_PATH, "--version"], { encoding: "utf8" });
    expect([v.status, v.stdout]).toEqual([0, `${VERSION}\n`]);
    const h = spawnSync(process.execPath, [MCP_PATH, "--help"], { encoding: "utf8" });
    expect(h.status).toBe(0);
    expect(h.stdout).toContain("--preset-dir");
  });

  it("exits 2 with a message on stderr for a relative preset folder or an unknown option", () => {
    const rel = spawnSync(process.execPath, [MCP_PATH, "--preset-dir", "relative/dir"], { encoding: "utf8" });
    expect(rel.status).toBe(2);
    expect(rel.stdout).toBe("");
    expect(rel.stderr).toContain("absolute");
    const bad = spawnSync(process.execPath, [MCP_PATH, "--bogus"], { encoding: "utf8" });
    expect([bad.status, bad.stdout]).toEqual([2, ""]);
  });
});

describe("standard output carries only protocol messages", () => {
  it("every stdout line of a real session (initialize, list, render, save, an error) is a JSON-RPC message", async () => {
    const s = rawSession({ args: ["--preset-dir", join(temp!, "presets")] });
    try {
      s.send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "raw", version: "0" } } });
      const init = await s.response(1);
      expect(init.result).toBeDefined();
      s.send({ jsonrpc: "2.0", method: "notifications/initialized" });
      s.send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
      s.send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "render_preset", arguments: { shipped: "noise-field", width: 64, svg: true } } });
      s.send({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "render_preset", arguments: { shipped: "no-such-preset" } } });
      s.send({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "save_preset", arguments: { shipped: "noise-field" } } });
      s.send({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "get_formula_reference", arguments: {} } });
      s.send({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "list_shipped_presets", arguments: {} } });
      for (const id of [2, 3, 4, 5, 6, 7]) await s.response(id);
      expect(s.lines().length).toBeGreaterThanOrEqual(7);
      for (const line of s.lines()) {
        const message = JSON.parse(line) as { jsonrpc?: string }; // throws (test fails) on any non-JSON line
        expect(message.jsonrpc, line.slice(0, 80)).toBe("2.0");
      }
      expect(s.stderr()).toContain("ready on stdio");
    } finally {
      expect(await s.end()).toBe(0); // closing stdin ends the server by itself
    }
  });
});

describe("tools over stdio", () => {
  it("lists exactly the thirteen tools, each with a description, schema descriptions and annotations", async () => {
    running = await connect();
    const { tools } = await running.client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      "get_edit_reference", "get_formula_reference", "list_saved_presets", "list_shipped_presets", "live_apply_edits", "live_connect_link", "live_get_state", "live_screenshot", "live_set_preset",
      "load_preset", "render_preset", "save_preset", "validate_preset",
    ]);
    for (const name of ["live_get_state", "live_screenshot"]) expect(tools.find((t) => t.name === name)!.annotations, name).toMatchObject({ readOnlyHint: true });
    for (const name of ["live_set_preset", "live_apply_edits"]) expect(tools.find((t) => t.name === name)!.annotations, name).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    expect(tools.find((t) => t.name === "live_connect_link")!.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    for (const t of tools.filter((x) => x.name.startsWith("live_"))) {
      const props = (t.inputSchema as { properties?: Record<string, { description?: string }> }).properties ?? {};
      for (const [prop, schema] of Object.entries(props)) expect(schema.description, `${t.name}.${prop}`).toBeTruthy();
      expect(t.description!.length, t.name).toBeLessThan(1200);
    }
    for (const name of ["live_get_state", "live_set_preset", "live_apply_edits"]) expect(tools.find((t) => t.name === name)!.description, name).toMatch(/0-based/);
    expect(running.client.getInstructions()).toContain("live_connect_link");
    expect(running.client.getInstructions()).toContain("live_apply_edits");
    expect(running.client.getInstructions()).toContain("get_edit_reference");
    expect(tools.find((t) => t.name === "get_edit_reference")!.annotations).toMatchObject({ readOnlyHint: true });
    expect(running.client.getInstructions()).toContain("Minimal valid preset: {");
    for (const name of ["list_saved_presets", "load_preset"]) {
      expect(tools.find((t) => t.name === name)!.annotations, name).toMatchObject({ readOnlyHint: true });
    }
    expect(tools.find((t) => t.name === "save_preset")!.annotations).toMatchObject({ destructiveHint: true });
    for (const t of tools) {
      expect(t.description?.length, t.name).toBeGreaterThan(40);
      expect(t.annotations, t.name).toBeDefined();
    }
    const render = tools.find((t) => t.name === "render_preset")!;
    const props = (render.inputSchema as { properties: Record<string, { description?: string }> }).properties;
    for (const name of ["preset", "shipped", "width", "transparent", "seed", "svg"]) expect(props[name]?.description, name).toBeTruthy();
    expect(render.description).toMatch(/no comparison/i);
    expect(render.description).toContain("smoothstep");
    expect(tools.find((t) => t.name === "render_preset")!.annotations).toMatchObject({ readOnlyHint: true });
    expect(tools.find((t) => t.name === "save_preset")!.annotations).toMatchObject({ readOnlyHint: false });
  });

  it("live_apply_edits: the schema and the description carry the limits from the bridge package (drift guard), the size of tools/list stays in budget", async () => {
    running = await connect();
    const { tools } = await running.client.listTools();
    const tool = tools.find((t) => t.name === "live_apply_edits")!;
    const schema = tool.inputSchema as { required?: string[]; properties: Record<string, { description?: string; maxItems?: number; minItems?: number; minimum?: number }> };
    expect(schema.required).toEqual(["edits"]);
    expect(schema.properties.edits.maxItems).toBe(BRIDGE_LIMITS.maxEditsPerBatch);
    expect(schema.properties.edits.minItems).toBe(1);
    expect(schema.properties.baseRevision.minimum).toBe(0);
    // The schema is loose (op names only); every field, type and limit is in get_edit_reference, which is generated from the strict schemas.
    const json = JSON.stringify(schema);
    expect(json).not.toContain("maxLength");
    // The op names are in the schema (enum); the description does not repeat them, only points at get_edit_reference.
    for (const op of EDIT_OPS) expect(json, op).toContain(`"${op}"`);
    expect(EDIT_OPS).toHaveLength(22);
    expect(tool.description).toContain("get_edit_reference");
    expect(tool.description).toContain(`${PRESET_LIMITS.equations} equations`);
    expect(tool.description).toContain(`${PRESET_LIMITS.polygons} polygons`);
    expect(tool.description).toContain(`${PRESET_LIMITS.guides} guides`);
    expect(tool.description).toContain(`${PRESET_LIMITS.polygonPoints} points`);
    expect(tool.description).toContain(`+-${PRESET_LIMITS.polygonCoordinate}`);
    const reference = await running.client.callTool({ name: "get_edit_reference", arguments: {} });
    expect(reference.isError).toBeFalsy();
    const referenceText = textOf(reference);
    for (const op of EDIT_OPS) expect(referenceText, op).toContain(describeEditOp(op));
    for (const n of [BRIDGE_LIMITS.maxGridSide, BRIDGE_LIMITS.maxSeed, BRIDGE_LIMITS.minSeed, PRESET_LIMITS.polygonPoints, PRESET_LIMITS.polygonNameLength, PRESET_LIMITS.layerNameLength]) {
      expect(referenceText, String(n)).toContain(String(n));
    }
    expect(referenceText).toContain("path?: string");
    const one = await running.client.callTool({ name: "get_edit_reference", arguments: { op: "setGrid" } });
    expect(textOf(one)).toContain(describeEditOp("setGrid"));
    expect(textOf(one)).not.toContain("setSeed");
    const referenceBytes = JSON.stringify(reference).length;
    expect(referenceBytes, `get_edit_reference is ${referenceBytes} bytes`).toBeLessThan(EDIT_REFERENCE_BUDGET_BYTES);
    // A rejected edit still explains itself: the op's usage is in the error.
    const refused = await running.client.callTool({ name: "live_apply_edits", arguments: { edits: [{ op: "setGrid", cols: BRIDGE_LIMITS.maxGridSide + 1 }] } });
    expect(refused.isError).toBe(true);
    expect(textOf(refused)).toContain(describeEditOp("setGrid"));
    for (const n of [BRIDGE_LIMITS.maxEditsPerBatch, BRIDGE_LIMITS.maxGridSide, PRESET_LIMITS.layers, PRESET_LIMITS.sliders, PRESET_LIMITS.formulaLength]) {
      expect(tool.description, String(n)).toContain(String(n));
    }
    expect(tool.description).toContain(`${BRIDGE_LIMITS.minSeed.toLocaleString("en-US")}`);
    expect(tool.description!.length).toBeLessThan(1800);
    // The whole tools/list answer is paid for in every chat that uses this server: keep the new tool small.
    const listBytes = JSON.stringify({ tools }).length;
    expect(listBytes, `tools/list is ${listBytes} bytes`).toBeLessThan(TOOLS_LIST_BUDGET_BYTES);
  });

  it("renders a shipped preset: image block, summary, structured content; the PNG matches the library", async () => {
    running = await connect();
    const r = await running.client.callTool({ name: "render_preset", arguments: { shipped: "honeycomb-flat", width: 160 } });
    expect(r.isError).toBeFalsy();
    const b = blocks(r);
    expect(b[0]).toMatchObject({ type: "image", mimeType: "image/png" });
    const bytes = Buffer.from(b[0].data!, "base64");
    const info = findShippedPreset("honeycomb-flat")!;
    const { grid } = evaluateDirect(info.preset);
    const size = exportSize(grid, 160);
    expect(readPngHeader(bytes)).toMatchObject({ width: size.width, height: size.height });
    const image = await decodePng(bytes);
    const bg = hslToRgb(info.preset.background.hue, info.preset.background.saturation, info.preset.background.lightness);
    expect(closeTo(pixelAt(image, 0, 0), [...bg, 255], 3)).toBe(true);
    expect(b[1].type).toBe("text");
    expect(r.structuredContent).toMatchObject({ width: size.width, height: size.height, svgIncluded: false });
  });

  it("returns the SVG as text equal to core's writer, and is deterministic across calls", async () => {
    running = await connect();
    const preset = makePreset({ name: "Dot" });
    const args = { preset: asObject(preset), width: 64, svg: true };
    const a = await running.client.callTool({ name: "render_preset", arguments: args });
    const b = await running.client.callTool({ name: "render_preset", arguments: args });
    const { grid, scene } = evaluateDirect(preset);
    expect(blocks(a)[2].text).toBe(renderSceneToSvg(grid, scene, { width: 64, transparent: false, title: "Dot" }));
    expect(blocks(a)[0].data).toBe(blocks(b)[0].data);
  });

  it("answers request problems with isError results, not protocol errors", async () => {
    running = await connect();
    const cases: Array<[string, Record<string, unknown>, RegExp]> = [
      ["render_preset", {}, /give a preset/],
      ["render_preset", { shipped: "nope" }, /no shipped preset named 'nope'/],
      ["render_preset", { shipped: "noise-field", width: 5000 }, /width/i], // the SDK's own input validation
      ["render_preset", { shipped: "noise-field", width: "wide" }, /width/i],
      ["render_preset", { preset: { version: 1, grid: { kind: "square", cols: 0, rows: 1 } } }, /grid\.cols/],
      ["validate_preset", { shipped: "noise-field", preset: "{}" }, /not both/],
      ["get_formula_reference", { topic: "nonsense" }, /topic/i],
    ];
    for (const [name, args, pattern] of cases) {
      const r = await running.client.callTool({ name, arguments: args });
      expect(r.isError, `${name} ${JSON.stringify(args)}`).toBe(true);
      expect(textOf(r), name).toMatch(pattern);
    }
  });

  it("refuses over-limit work with a clear isError result", async () => {
    running = await connect();
    const big = makePreset({ grid: { kind: "square", cols: 600, rows: 600 } }); // 360,000 cell-layers
    const r = await running.client.callTool({ name: "render_preset", arguments: { preset: asObject(big), width: 100 } });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toContain("Too much work");
  });

  it("validate_preset: valid, and invalid as data", async () => {
    running = await connect();
    const ok = await running.client.callTool({ name: "validate_preset", arguments: { shipped: "noise-field" } });
    expect(ok.isError).toBeFalsy();
    expect(ok.structuredContent).toMatchObject({ valid: true, errors: [] });
    const bad = await running.client.callTool({
      name: "validate_preset",
      arguments: { preset: asObject(makePreset({ layers: [{ shape: "circle", formulas: { size: "a < b" } }] })) },
    });
    expect(bad.isError).toBeFalsy();
    expect(bad.structuredContent).toMatchObject({ valid: false });
    expect(textOf(bad)).toContain("layer 1, size");
  });

  it("list_shipped_presets and get_formula_reference", async () => {
    running = await connect();
    const list = await running.client.callTool({ name: "list_shipped_presets", arguments: { include_json: true } });
    const presets = (list.structuredContent as { presets: Array<{ slug: string; json: string }> }).presets;
    expect(presets.map((p) => p.slug)).toEqual(listShippedPresets().map((p) => p.slug));
    for (const p of presets) expect(parsePresetText(p.json).ok).toBe(true);
    const ref = await running.client.callTool({ name: "get_formula_reference", arguments: { topic: "functions" } });
    expect(Object.keys(ref.structuredContent as object)).toEqual(["functions"]);
    expect(textOf(ref)).toContain("smoothstep");
  });
});

describe("save_preset over stdio", () => {
  it("is off by default: an error explaining how to turn it on, and the tool description says so", async () => {
    running = await connect();
    const { tools } = await running.client.listTools();
    expect(tools.find((t) => t.name === "save_preset")!.description).toContain("switched off");
    const r = await running.client.callTool({ name: "save_preset", arguments: { shipped: "noise-field" } });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toContain("--preset-dir");
    expect(running.stderr()).toContain("off");
  });

  it("saves into --preset-dir, never overwrites without overwrite: true, and stays inside the folder", async () => {
    const dir = join(temp!, "presets");
    running = await connect({ args: ["--preset-dir", dir] });
    const preset = makePreset({ name: "Saved one" });
    const saved = await running.client.callTool({ name: "save_preset", arguments: { preset: asObject(preset) } });
    expect(saved.isError).toBeFalsy();
    expect(await readdir(dir)).toEqual(["Saved-one.gcc.json"]);
    expect(await readFile(join(dir, "Saved-one.gcc.json"), "utf8")).toBe(serializePreset(preset));
    expect(saved.structuredContent).toMatchObject({ saved: true, path: join(dir, "Saved-one.gcc.json") });

    const again = await running.client.callTool({ name: "save_preset", arguments: { preset: asObject(preset) } });
    expect(again.isError).toBe(true);
    const replaced = await running.client.callTool({ name: "save_preset", arguments: { preset: asObject(preset), overwrite: true } });
    expect(replaced.isError).toBeFalsy();

    const evil = await running.client.callTool({ name: "save_preset", arguments: { preset: asObject(preset), fileName: "../../escape" } });
    expect(evil.isError).toBeFalsy();
    expect((await readdir(temp!)).sort()).toEqual(["presets"]);
    expect((await readdir(dir)).sort()).toEqual(["Saved-one.gcc.json", "escape.gcc.json"]);
  });

  it("reads the folder from GCC_PRESET_DIR, and the argument wins over it", async () => {
    const fromEnv = join(temp!, "env");
    const fromArg = join(temp!, "arg");
    running = await connect({ env: { GCC_PRESET_DIR: fromEnv } });
    await running.client.callTool({ name: "save_preset", arguments: { shipped: "noise-field" } });
    expect(await readdir(fromEnv)).toHaveLength(1);
    await running.close();
    running = await connect({ args: ["--preset-dir", fromArg], env: { GCC_PRESET_DIR: fromEnv } });
    await running.client.callTool({ name: "save_preset", arguments: { shipped: "hexagon-rings" } });
    expect(await readdir(fromArg)).toHaveLength(1);
    expect(await readdir(fromEnv)).toHaveLength(1);
  });
});

describe("list_saved_presets and load_preset over stdio", () => {
  it("are errors with instructions when no folder is configured", async () => {
    running = await connect();
    for (const [name, args] of [["list_saved_presets", {}], ["load_preset", { fileName: "x" }]] as const) {
      const r = await running.client.callTool({ name, arguments: args });
      expect(r.isError, name).toBe(true);
      expect(textOf(r), name).toContain("--preset-dir");
    }
    const { tools } = await running.client.listTools();
    expect(tools.find((t) => t.name === "load_preset")!.description).toContain("No preset folder is configured");
  });

  it("round-trips: save, list, load, edit and render the loaded JSON", async () => {
    const dir = join(temp!, "presets");
    running = await connect({ args: ["--preset-dir", dir] });
    const preset = makePreset({ name: "Round trip", grid: { kind: "hex-flat", cols: 3, rows: 2 } });
    await running.client.callTool({ name: "save_preset", arguments: { preset: asObject(preset) } });

    const listed = await running.client.callTool({ name: "list_saved_presets", arguments: {} });
    expect(listed.isError).toBeFalsy();
    const entries = (listed.structuredContent as { presets: Array<{ fileName: string; name: string; valid: boolean; grid: { kind: string } }> }).presets;
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ fileName: "Round-trip.gcc.json", name: "Round trip", valid: true, grid: { kind: "hex-flat" } });

    const loaded = await running.client.callTool({ name: "load_preset", arguments: { fileName: entries[0].fileName } });
    expect(loaded.isError).toBeFalsy();
    const json = (loaded.structuredContent as { json: string }).json;
    expect(json).toBe(serializePreset(preset));
    expect(textOf(loaded)).toContain(json);

    const rendered = await running.client.callTool({ name: "render_preset", arguments: { preset: json, width: 64 } });
    expect(rendered.isError).toBeFalsy();
    expect(blocks(rendered)[0].type).toBe("image");
  });

  it("load_preset cannot be made to read outside the folder", async () => {
    const dir = join(temp!, "presets");
    await writeFile(join(temp!, "secret.gcc.json"), serializePreset(makePreset({ name: "SECRET" })));
    running = await connect({ args: ["--preset-dir", dir] });
    await running.client.callTool({ name: "save_preset", arguments: { shipped: "noise-field" } }); // creates the folder
    for (const fileName of ["../secret", "..\\secret.gcc.json", join(temp!, "secret.gcc.json"), "a/../../secret"]) {
      const r = await running.client.callTool({ name: "load_preset", arguments: { fileName } });
      expect(r.isError, fileName).toBe(true);
      expect(JSON.stringify(r), fileName).not.toContain("SECRET");
    }
  });
});

describe("the live link over stdio (end to end)", () => {
  const initialize = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "raw", version: "0" } } };

  /** Is the loopback port free (can we bind it)? */
  const portFree = (port: number) =>
    new Promise<boolean>((resolveFree) => {
      const probe = createServer();
      probe.once("error", () => resolveFree(false));
      probe.listen(port, "127.0.0.1", () => probe.close(() => resolveFree(true)));
    });

  it("live_connect_link opens the listener, a tab connects and is served, and closing stdin closes the tab (1001), frees the port and exits 0", async () => {
    const s = rawSession();
    const tab = new FakeTab();
    try {
      s.send(initialize);
      await s.response(1);
      s.send({ jsonrpc: "2.0", method: "notifications/initialized" });
      expect(s.stderr()).not.toContain("listening on");
      s.send({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "live_connect_link", arguments: {} } });
      const connectReply = (await s.response(2)).result as { isError?: boolean; structuredContent: { link: string; port: number } };
      expect(connectReply.isError).toBeFalsy();
      const { link, port } = connectReply.structuredContent;
      const parsed = parseLink(link);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) return;
      expect(parsed.port).toBe(port);
      expect(s.stderr()).toContain("listening on 127.0.0.1");
      expect(s.stderr()).not.toContain(parsed.token); // the token never reaches the log

      const outcome = await tab.connect({ base: `ws://127.0.0.1:${port}`, origin: "http://localhost:5173", token: parsed.token });
      expect(outcome.kind).toBe("welcome");

      // a tool call goes through the real socket to the fake tab and back
      s.send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "live_get_state", arguments: {} } });
      const state = (await s.response(3)).result as { isError?: boolean; structuredContent: { revision: number } };
      expect(state.isError).toBeFalsy();
      expect(state.structuredContent.revision).toBe(0);
      expect(tab.received().map((r) => r.method)).toEqual(["get_state"]);

      // stdin ends: the process must stop the bridge itself (a connected socket would keep it alive)
      const exit = s.end();
      expect(await tab.closed()).toBe(1001);
      expect(await exit).toBe(0);
      expect(await portFree(port)).toBe(true);
      for (const line of s.lines()) expect((JSON.parse(line) as { jsonrpc?: string }).jsonrpc).toBe("2.0");
    } finally {
      tab.close();
      s.kill();
    }
  });

  it("with --no-live, live_connect_link answers that the link is switched off and no port is opened", async () => {
    const s = rawSession({ args: ["--no-live"] });
    try {
      s.send(initialize);
      await s.response(1);
      s.send({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "live_connect_link", arguments: {} } });
      const r = (await s.response(2)).result as { isError?: boolean; content: Array<{ text: string }> };
      expect(r.isError).toBe(true);
      expect(r.content[0].text).toContain("--no-live");
      expect(s.stderr()).not.toContain("listening on");
    } finally {
      expect(await s.end()).toBe(0);
    }
  });
});

describe("the server process", () => {
  it("works from another working directory and ends when the host closes the connection", async () => {
    running = await connect({ cwd: resolve(temp!) });
    const r = await running.client.callTool({ name: "get_formula_reference", arguments: { topic: "shapes" } });
    expect(r.isError).toBeFalsy();
  });
});
