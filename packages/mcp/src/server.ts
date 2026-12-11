import { applyEditsParamsSchema, BRIDGE_LIMITS, EDIT_OPS } from "@gcc/bridge";
import { PRESET_LIMITS } from "@gcc/core";
import { MAX_SEED, MIN_SEED } from "@gcc/node";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { Bridge } from "./bridge/bridge";
import type { BridgeLike } from "./bridge/live";
import type { Config } from "./config";
import { buildFormulaGuide, PRESET_SKELETON } from "./guide";
import { MCP_DEFAULT_WIDTH, MCP_MAX_LISTED_FILES, MCP_MAX_PNG_BYTES, MCP_MAX_PRESET_CHARS, MCP_MAX_WIDTH } from "./limits";
import { log } from "./log";
import { errorResult, type ToolResult } from "./results";
import { presetSourceShape } from "./source";
import { handleEditReference } from "./tools/editReference";
import { handleListShipped } from "./tools/list";
import { handleReference, REFERENCE_TOPICS } from "./tools/reference";
import { handleRender } from "./tools/render";
import { handleConnectLink, handleLiveApplyEdits, handleLiveScreenshot, handleLiveSetPreset, handleLiveState } from "./tools/live";
import { handleSave } from "./tools/save";
import { handleListSaved, handleLoad } from "./tools/saved";
import { handleValidate } from "./tools/validate";
import { VERSION } from "./version";

const INSTRUCTIONS = [
  "Generative Cell Canvas draws a grid of cells (square or hexagonal) where every cell's shape, size, colour and rotation come from short math formulas.",
  "Workflow: get_formula_reference (what formulas may use) or list_shipped_presets with include_json (complete examples), write or adapt a preset, validate_preset, render_preset to look at the result, adjust, then save_preset to keep it.",
  "Earlier work: list_saved_presets shows what is in the preset folder and load_preset returns one saved preset's JSON to continue from (both need the preset folder to be configured).",
  `A preset is JSON; render_preset and validate_preset take it as 'preset' (object or JSON text) or a shipped preset as 'shipped'. Minimal valid preset: ${PRESET_SKELETON}`,
  "Live link: live_connect_link gives a link the user opens to connect their browser tab; then live_get_state, live_screenshot, live_set_preset and live_apply_edits (small typed changes, several at once, including shared equations; get_edit_reference lists the fields of each op) work on what they see.",
].join(" ");

/** The shape every handler result must have for the SDK (typed output is checked at run time, so the cast only silences compile-time narrowing). */
const forSdk = (r: ToolResult): never => r as never;

/** Wrap a handler so that nothing it throws reaches the protocol as an opaque error. */
function guarded<A>(name: string, fn: (args: A) => ToolResult | Promise<ToolResult>): (args: A) => Promise<never> {
  return async (args) => {
    try {
      return forSdk(await fn(args));
    } catch (err) {
      log(`tool ${name} failed: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
      return forSdk(errorResult(`Internal error in ${name}: ${err instanceof Error ? err.message : String(err)}`));
    }
  };
}

export interface ServerDeps {
  /** The process-wide browser bridge. Default: a switched-off one (what the 5b tests get). */
  bridge?: BridgeLike;
}

/**
 * Build one server instance. `serveStdio` calls this factory itself (it wants a factory), and Phase 5c can pass
 * more dependencies (a browser bridge) and register more tools next to these.
 */
export function createServer(config: Config, deps: ServerDeps = {}): McpServer {
  // The live_* tools use deps.bridge; without one (the 5b tests) the feature is off.
  const bridge = deps.bridge ?? new Bridge({ ...config.live, enabled: false, version: VERSION, log });
  const guide = buildFormulaGuide();
  const server = new McpServer({ name: "gcc-canvas", version: VERSION }, { instructions: INSTRUCTIONS });
  const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

  server.registerTool(
    "validate_preset",
    {
      title: "Validate a preset",
      description: `Check a Generative Cell Canvas preset without rendering it: the JSON structure (errors name the field, for example 'grid.cols: must be at least 1') and every formula (syntax, unknown variables or functions, slider names, hex-only variables on a square grid). An invalid preset is reported as data (valid: false) with the problems, not as a failed call.\n\n${guide}`,
      inputSchema: z.object(presetSourceShape),
      outputSchema: z.object({
        valid: z.boolean(),
        name: z.string().nullable().optional(),
        grid: z.object({ kind: z.string(), cols: z.number(), rows: z.number() }).optional(),
        layers: z.number().optional(),
        sliders: z.number().optional(),
        errors: z.array(z.string()),
        warnings: z.array(z.string()),
      }),
      annotations: { title: "Validate a preset", ...readOnly },
    },
    guarded("validate_preset", handleValidate)
  );

  server.registerTool(
    "render_preset",
    {
      title: "Render a preset to an image",
      description: `Render a preset and return it as a PNG image (width ${MCP_DEFAULT_WIDTH} px by default, at most ${MCP_MAX_WIDTH}; the height follows the grid). Optionally also return the SVG markup as text (svg: true; small grids only). 'seed' replaces the preset's seed for this render only; 'transparent' leaves the background out. Mistakes (invalid preset, formula error, over a size limit) come back as an error result with the reason.\n\n${guide}`,
      inputSchema: z.object({
        ...presetSourceShape,
        width: z.number().int().min(1).max(MCP_MAX_WIDTH).optional().describe(`Image width in pixels, 1 to ${MCP_MAX_WIDTH} (default ${MCP_DEFAULT_WIDTH}).`),
        transparent: z.boolean().optional().describe("Leave the background out (alpha 0 where nothing is drawn). Default false."),
        seed: z.number().int().min(MIN_SEED).max(MAX_SEED).optional().describe("Whole number that replaces the preset's seed for this render only (changes noise())."),
        svg: z.boolean().optional().describe("Also return the SVG markup as a text block. Refused (the PNG is still returned) for large grids. Default false."),
      }),
      outputSchema: z.object({
        name: z.string().nullable(),
        width: z.number(),
        height: z.number(),
        bytes: z.number(),
        seed: z.number(),
        transparent: z.boolean(),
        svgIncluded: z.boolean(),
        warnings: z.array(z.string()),
      }),
      annotations: { title: "Render a preset to an image", ...readOnly },
    },
    guarded("render_preset", handleRender)
  );

  server.registerTool(
    "list_shipped_presets",
    {
      title: "List the shipped presets",
      description:
        "List the presets that ship with Generative Cell Canvas (slug, name, grid, number of layers and sliders). The slug or name can be used as 'shipped' in render_preset, validate_preset and save_preset. With include_json: true each entry also carries the complete preset JSON, which is the best example of the format to copy and edit.",
      inputSchema: z.object({ include_json: z.boolean().optional().describe("Include the complete preset JSON of each entry. Default false.") }),
      outputSchema: z.object({
        presets: z.array(
          z.object({
            slug: z.string(),
            name: z.string(),
            grid: z.object({ kind: z.string(), cols: z.number(), rows: z.number() }),
            layers: z.number(),
            sliders: z.number(),
            json: z.string().optional(),
          })
        ),
      }),
      annotations: { title: "List the shipped presets", ...readOnly },
    },
    guarded("list_shipped_presets", handleListShipped)
  );

  server.registerTool(
    "get_formula_reference",
    {
      title: "Formula reference",
      description:
        "The vocabulary of preset formulas, straight from the app: functions, variables, constants, layer properties (with default and range) and shapes. Use it before writing formulas. There are no comparison or logical operators. topic: all (default), functions, variables, constants, properties or shapes.",
      inputSchema: z.object({ topic: z.enum(REFERENCE_TOPICS).optional().describe("Which part of the reference. Default all.") }),
      outputSchema: z.object({
        functions: z.array(z.looseObject({ name: z.string() })).optional(),
        variables: z.array(z.looseObject({ name: z.string() })).optional(),
        constants: z.array(z.looseObject({ name: z.string() })).optional(),
        properties: z.array(z.looseObject({ name: z.string() })).optional(),
        shapes: z.array(z.looseObject({ name: z.string() })).optional(),
      }),
      annotations: { title: "Formula reference", ...readOnly },
    },
    guarded("get_formula_reference", handleReference)
  );

  server.registerTool(
    "save_preset",
    {
      title: "Save a preset to the preset folder",
      description: config.presetDir
        ? `Save a preset as a .gcc.json file in the preset folder (${config.presetDir}), which the web app can import. Give 'preset' or 'shipped'. The file name is made from fileName (or the preset's name) with only letters, digits and . _ - kept; you cannot choose a folder. An existing file is never replaced unless overwrite is true. The preset must be valid (formulas are checked first).`
        : "Save a preset as a .gcc.json file. Saving is currently switched off on this server (no preset folder is configured), so this tool returns an error explaining how the person running the server can enable it (--preset-dir or GCC_PRESET_DIR).",
      inputSchema: z.object({
        ...presetSourceShape,
        fileName: z.string().min(1).max(200).optional().describe("File name without a folder, for example 'dots-v2'. Unsafe characters are replaced; '.gcc.json' is added. Default: from the preset's name."),
        overwrite: z.boolean().optional().describe("Replace an existing file with the same name. Default false."),
      }),
      outputSchema: z.object({
        saved: z.boolean(),
        name: z.string().nullable(),
        fileName: z.string(),
        requestedName: z.string().optional(),
        path: z.string(),
        bytes: z.number(),
        overwritten: z.boolean(),
      }),
      annotations: { title: "Save a preset", readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    },
    guarded("save_preset", (args: Parameters<typeof handleSave>[0]) => handleSave(args, { presetDir: config.presetDir }))
  );

  const folderNote = config.presetDir
    ? `The preset folder is ${config.presetDir}.`
    : "No preset folder is configured on this server, so this tool returns an error (enable with --preset-dir or GCC_PRESET_DIR).";

  server.registerTool(
    "list_saved_presets",
    {
      title: "List saved presets",
      description: `List the presets saved in the preset folder (the ones save_preset wrote): file name, preset name, grid, number of layers and sliders, size. Not recursive; at most ${MCP_MAX_LISTED_FILES} files, sorted by name. Files that are not valid presets are listed as such. Use a listed file name with load_preset. ${folderNote}`,
      inputSchema: z.object({}),
      outputSchema: z.object({
        folder: z.string(),
        presets: z.array(
          z.object({
            fileName: z.string(),
            bytes: z.number(),
            valid: z.boolean().optional(),
            name: z.string().nullable().optional(),
            grid: z.object({ kind: z.string(), cols: z.number(), rows: z.number() }).optional(),
            layers: z.number().optional(),
            sliders: z.number().optional(),
            error: z.string().optional(),
            note: z.string().optional(),
          })
        ),
        truncated: z.boolean(),
      }),
      annotations: { title: "List saved presets", ...readOnly },
    },
    guarded("list_saved_presets", (args: Record<string, never>) => handleListSaved(args, { presetDir: config.presetDir }))
  );

  server.registerTool(
    "load_preset",
    {
      title: "Load a saved preset",
      description: `Read one saved preset from the preset folder by file name (as shown by list_saved_presets, with or without .gcc.json) and return its JSON, validated, so you can edit it and pass it to render_preset, validate_preset or save_preset. Only plain file names are accepted (no folders, drive letters or special characters). Files over ${MCP_MAX_PRESET_CHARS.toLocaleString("en-US")} characters are refused. ${folderNote}`,
      inputSchema: z.object({ fileName: z.string().min(1).max(200).describe("File name from list_saved_presets, for example 'dots-v2.gcc.json' or 'dots-v2'. No folders.") }),
      outputSchema: z.object({
        fileName: z.string(),
        path: z.string(),
        name: z.string().nullable(),
        bytes: z.number(),
        json: z.string(),
      }),
      annotations: { title: "Load a saved preset", ...readOnly },
    },
    guarded("load_preset", (args: Parameters<typeof handleLoad>[0]) => handleLoad(args, { presetDir: config.presetDir }))
  );

  const liveDeps = { bridge };
  const liveReadOnly = { ...readOnly, idempotentHint: true } as const;
  const noTabNote = "If no tab is connected, call live_connect_link first.";
  const layerNote = "Layer indices (\"layer\") are 0-based; the app shows them 1-based.";
  const watchNote = "The user is watching the same scene: say what you are about to change.";

  server.registerTool(
    "get_edit_reference",
    {
      title: "Edit operation reference",
      description: "The fields, types and limits of one edit operation of live_apply_edits, or of all of them (without op). Generated from the schemas that validate the edits. Call it before using an op you do not know; a refused edit also shows the usage of its op.",
      inputSchema: z.object({ op: z.enum(EDIT_OPS).optional().describe("One op name. Default: all ops.") }),
      outputSchema: z.object({ ops: z.array(z.object({ op: z.string(), usage: z.string() })) }),
      annotations: { title: "Edit operation reference", ...readOnly },
    },
    guarded("get_edit_reference", handleEditReference)
  );

  server.registerTool(
    "live_connect_link",
    {
      title: "Get the link to connect the browser tab",
      description:
        "Start the live link (first call) and return a link for the user. The user opens it in their browser and presses Connect in the Agent panel; nothing connects until they do. Then live_get_state, live_screenshot and live_set_preset work on the scene they have open. The link holds a secret, so show it only to the user. Also reports whether a tab is connected and whether agent control is paused. renew: true makes a new link, the old one stops working and the connected tab is disconnected.",
      inputSchema: z.object({ renew: z.boolean().optional().describe("Make a new link and disconnect the connected tab. Default false.") }),
      outputSchema: z.object({ link: z.string(), port: z.number(), webUrl: z.string(), connected: z.boolean(), paused: z.boolean(), listening: z.boolean() }),
      annotations: { title: "Get the link to connect the browser tab", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    guarded("live_connect_link", (args: { renew?: boolean }) => handleConnectLink(args, liveDeps))
  );

  server.registerTool(
    "live_get_state",
    {
      title: "Read the scene open in the browser",
      description: `Read the scene the user has open in their browser tab: the preset JSON (the same JSON that Export JSON writes, usable as is with render_preset, validate_preset and save_preset), a revision number, whether the scene currently draws (or the first formula error, with layer, property and character range) and whether the user paused agent control. ${layerNote} Pass the revision as baseRevision when you write. ${noTabNote}`,
      inputSchema: z.object({}),
      outputSchema: z.looseObject({ revision: z.number(), paused: z.boolean(), name: z.string().nullable(), preset: z.record(z.string(), z.unknown()).nullable(), presetErrors: z.array(z.string()) }),
      annotations: { title: "Read the scene open in the browser", ...liveReadOnly },
    },
    guarded("live_get_state", (args: Record<string, never>) => handleLiveState(args, liveDeps))
  );

  server.registerTool(
    "live_screenshot",
    {
      title: "Screenshot of the scene in the browser",
      description: `PNG of what the user’s tab would export now (width ${MCP_DEFAULT_WIDTH} px by default, at most ${MCP_MAX_WIDTH}; at most ${MCP_MAX_PNG_BYTES.toLocaleString("en-US")} bytes). If the current scene has a formula error you get the error, not a stale picture. ${noTabNote}`,
      inputSchema: z.object({
        width: z.number().int().min(16).max(MCP_MAX_WIDTH).optional().describe(`Image width in pixels, 16 to ${MCP_MAX_WIDTH} (default ${MCP_DEFAULT_WIDTH}).`),
        transparent: z.boolean().optional().describe("Leave the background out. Default false."),
      }),
      outputSchema: z.object({ width: z.number(), height: z.number(), bytes: z.number(), revision: z.number() }),
      annotations: { title: "Screenshot of the scene in the browser", ...liveReadOnly },
    },
    guarded("live_screenshot", (args: { width?: number; transparent?: boolean }) => handleLiveScreenshot(args, liveDeps))
  );

  server.registerTool(
    "live_set_preset",
    {
      title: "Replace the scene in the browser",
      description: `Replace the whole scene in the user’s tab with a preset, with the same effect as their Import JSON (refused if cells x layers is over ${BRIDGE_LIMITS.maxCellLayers.toLocaleString("en-US")}). Give preset (JSON object or text) or shipped. ${watchNote} Pass baseRevision (from live_get_state or the last reply); without it the last writer wins. The user can undo. Refused while agent control is paused. ${layerNote} ${noTabNote}`,
      inputSchema: z.object({
        ...presetSourceShape,
        baseRevision: z.number().int().min(0).optional().describe("The revision you based this on. If the scene has changed since, nothing is applied and you get the new revision."),
      }),
      outputSchema: z.looseObject({ revision: z.number(), warnings: z.array(z.string()) }),
      annotations: { title: "Replace the scene in the browser", readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    },
    guarded("live_set_preset", (args: Parameters<typeof handleLiveSetPreset>[0]) => handleLiveSetPreset(args, liveDeps))
  );

  server.registerTool(
    "live_apply_edits",
    {
      title: "Edit the scene in the browser",
      description: `Edit the scene in the user’s tab with a list of typed operations, applied all or none (at most ${BRIDGE_LIMITS.maxEditsPerBatch}). Op names and fields: get_edit_reference (at and to are layer indices; sliders, equations, polygons and guides go by name). Limits: grid sides 1 to ${BRIDGE_LIMITS.maxGridSide}, and cells x layers at most ${BRIDGE_LIMITS.maxCellLayers.toLocaleString("en-US")} (more is refused), ${PRESET_LIMITS.layers} layers, ${PRESET_LIMITS.sliders} sliders, ${PRESET_LIMITS.equations} equations, ${PRESET_LIMITS.polygons} polygons of 3 to ${PRESET_LIMITS.polygonPoints} points (coordinates within +-${PRESET_LIMITS.polygonCoordinate}), ${PRESET_LIMITS.guides} guides, formula ${PRESET_LIMITS.formulaLength} characters, seed ${MIN_SEED.toLocaleString("en-US")} to ${MAX_SEED.toLocaleString("en-US")}. Example: {"edits":[{"op":"setFormula","layer":0,"property":"size","formula":"0.4 + 0.3 * sin(x)"},{"op":"setSeed","seed":7}],"baseRevision":12}. A formula that fails to compile is applied and reported. ${watchNote} Pass baseRevision (from live_get_state or the last reply); without it the last writer wins. Refused while paused; the user can undo. ${layerNote} ${noTabNote}`,
      // Loose on purpose: the fields of each op are not advertised here (they cost tools/list bytes in every chat); get_edit_reference
      // documents them and the handler validates every edit strictly with the schemas of @gcc/bridge.
      inputSchema: z.object({
        edits: z.array(z.looseObject({ op: z.enum(EDIT_OPS) })).min(1).max(BRIDGE_LIMITS.maxEditsPerBatch).describe(`1 to ${BRIDGE_LIMITS.maxEditsPerBatch} operations, applied in order; later ones see the effect of earlier ones.`),
        baseRevision: applyEditsParamsSchema.shape.baseRevision.describe("The revision you based this on. If the scene has changed since, nothing is applied and you get the new revision."),
      }),
      outputSchema: z.looseObject({ revision: z.number(), applied: z.number(), warnings: z.array(z.string()) }),
      annotations: { title: "Edit the scene in the browser", readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    },
    guarded("live_apply_edits", (args: unknown) => handleLiveApplyEdits(args, liveDeps))
  );

  return server;
}
