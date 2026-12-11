import { applyEditsParamsSchema, describeEditOp, EDIT_OPS, isEditOp, type EditOp, type ApplyEditsResult, type ErrorBody, type FrameInfo, type ScreenshotResult, type SetPresetResult, type StateResult } from "@gcc/bridge";
import { serializePreset } from "@gcc/core";
import { readPngHeader } from "@gcc/node";
import { LiveDisabledError, type BridgeLike } from "../bridge/live";
import { MCP_MAX_PRESET_CHARS } from "../limits";
import { errorResult, failureResult, textResult, type ImageBlock, type ToolResult } from "../results";
import { PRESET_HINT, resolvePresetSource, type PresetSourceArgs } from "../source";

export interface LiveDeps {
  bridge: BridgeLike;
}

export const NO_TAB_TEXT =
  "No browser tab is connected to the agent link. Call live_connect_link, show the link it returns to the user, and ask them to open it in their browser and press Connect in the Agent panel. Then call this tool again.";
export const LIVE_OFF_TEXT = "The live link is switched off on this server (started with --no-live).";

/** One plain sentence for each error the tab (or the bridge) can answer with, ending in what to do. */
export function describeBridgeError(error: Pick<ErrorBody, "code" | "message" | "data">): string {
  const { code, message, data } = error;
  switch (code) {
    case "no_tab":
      return NO_TAB_TEXT;
    case "busy":
      return "The tab is busy with other requests from the agent link (the queue is full). Wait a moment and try again.";
    case "timeout":
      return "The tab did not answer in time; the page may be busy or in a background tab. Try again.";
    case "paused":
      return "Not applied: the user has paused agent control; ask them to press Resume, then try again.";
    case "stale_revision":
      return `Not applied: the scene in the tab has changed since the baseRevision you passed${data?.currentRevision !== undefined ? ` (it is revision ${data.currentRevision} now)` : ""}. Call live_get_state, look at what changed, and try again with the new revision.`;
    case "invalid_edit":
      return `Nothing was applied. ${message}`;
    case "invalid_preset":
      return `The tab refused the preset (nothing was changed): ${message}`;
    case "formula_error":
      return `The current scene cannot be drawn: ${message}. Call live_get_state for the details, or fix the formula first.`;
    case "too_large":
      return `Something was too large (${message}). For a screenshot ask for a smaller width; for a preset send a smaller one.`;
    case "rate_limited":
      return `The tab limits how fast changes may come in; wait ${data?.retryAfterMs !== undefined ? `${data.retryAfterMs} ms` : "a moment"} and try again.`;
    case "unknown_method":
      return "The browser app does not know this request; it is probably an older version. Ask the user to reload the page or update the app.";
    case "bad_request":
      return `The tab could not understand the request: ${message}`;
    case "export_failed":
      return `The tab could not draw the image: ${message}`;
    case "internal":
      return `The tab failed internally: ${message}`;
  }
}

/** The text for a failed reply, with the one place the "switched off" case is told apart from "no tab". */
function replyError(bridge: BridgeLike, error: ErrorBody): ToolResult {
  if (error.code === "no_tab" && !bridge.status().enabled) return errorResult(LIVE_OFF_TEXT);
  return errorResult(describeBridgeError(error));
}

function frameLine(frame: FrameInfo): string {
  if (frame.ok) {
    return `The scene draws: ${frame.cols} x ${frame.rows} cells, ${frame.cellLayers.toLocaleString("en-US")} cell-layers${frame.warnings.length ? `; warnings: ${frame.warnings.join(" ")}` : ""}.`;
  }
  const where =
    frame.layerIndex !== undefined
      ? ` at layer index ${frame.layerIndex} (layer ${frame.layerIndex + 1} in the app)${frame.property ? `, property ${frame.property}` : ""}${frame.start !== undefined && frame.end !== undefined ? `, characters ${frame.start}-${frame.end}` : ""}`
      : "";
  return `The scene has a formula error${where}: ${frame.error}`;
}

export async function handleConnectLink(args: { renew?: boolean }, deps: LiveDeps): Promise<ToolResult> {
  try {
    const info = await deps.bridge.ensureStarted(args.renew ? { renew: true } : undefined);
    const status = deps.bridge.status();
    const lines = [
      `Link for the user: ${info.link}`,
      "Tell the user to open this link in their browser, then press Connect in the Agent panel; nothing connects until they do. The link only works on this computer and holds a secret, so do not post it anywhere else.",
      status.connected
        ? `A tab is connected${status.paused ? ", but the user has paused agent control (reads still work; changes are refused until they press Resume)" : ""}.`
        : "No tab is connected yet.",
    ];
    if (args.renew) lines.push("The link was renewed: the old link no longer works and the tab that was connected has been disconnected.");
    return textResult(lines.join("\n"), {
      link: info.link,
      port: info.port,
      webUrl: info.webUrl,
      connected: status.connected,
      paused: status.paused,
      listening: status.listening,
    });
  } catch (err) {
    if (err instanceof LiveDisabledError) return errorResult(LIVE_OFF_TEXT);
    throw err;
  }
}

export async function handleLiveState(_args: Record<string, never>, deps: LiveDeps): Promise<ToolResult> {
  if (!deps.bridge.status().enabled) return errorResult(LIVE_OFF_TEXT);
  const reply = await deps.bridge.request("get_state", {});
  if (!reply.ok) return replyError(deps.bridge, reply.error);
  const s = reply.result as StateResult;
  const lines = [
    `Live state: revision ${s.revision}. ${s.paused ? "The user has paused agent control (changes are refused)." : "The user has not paused agent control."}${s.undoAvailable ? " The user can still undo your last change." : ""}${s.pending ? " A large grid is still being recomputed in the tab." : ""}`,
    `Layer indices below are 0-based, as in the preset JSON; the app shows them 1-based ("layer 1").`,
    frameLine(s.frame),
  ];
  if (s.preset) {
    const json = JSON.stringify(s.preset, null, 2);
    if (json.length > MCP_MAX_PRESET_CHARS) {
      return errorResult(
        `The preset in the tab is too large to return here (${json.length.toLocaleString("en-US")} characters; the limit is ${MCP_MAX_PRESET_CHARS.toLocaleString("en-US")}). Use live_screenshot to see it.`
      );
    }
    lines.push(`Preset${s.name ? ` "${s.name}"` : ""}:`, json, `To change it, pass revision ${s.revision} as baseRevision to live_set_preset, so nothing the user typed in the meantime is overwritten.`);
  } else {
    lines.push(`The scene cannot be a preset right now (the user is probably editing): ${s.presetErrors.join("; ")}`, "Try again in a moment.");
  }
  return textResult(lines.join("\n"), s as unknown as Record<string, unknown>);
}

/** The server checks what the tab sent before it goes into the chat: a real PNG of the claimed size and byte count. */
function validPng(r: ScreenshotResult): Uint8Array | null {
  const bytes = Buffer.from(r.data, "base64");
  if (bytes.length !== r.bytes) return null;
  const header = readPngHeader(bytes);
  if (!header || header.width !== r.width || header.height !== r.height) return null;
  return bytes;
}

export async function handleLiveScreenshot(args: { width?: number; transparent?: boolean }, deps: LiveDeps): Promise<ToolResult> {
  if (!deps.bridge.status().enabled) return errorResult(LIVE_OFF_TEXT);
  const params: Record<string, unknown> = {};
  if (args.width !== undefined) params.width = args.width;
  if (args.transparent !== undefined) params.transparent = args.transparent;
  const reply = await deps.bridge.request("screenshot", params);
  if (!reply.ok) return replyError(deps.bridge, reply.error);
  const r = reply.result as ScreenshotResult;
  if (!validPng(r)) return errorResult("Refused: the tab sent an image that is not a valid PNG of the size it claimed (the tab may be a different version). Try again, or ask the user to reload the page.");
  const image: ImageBlock = { type: "image", data: r.data, mimeType: "image/png" };
  return {
    content: [image, { type: "text", text: `Screenshot of the tab: ${r.width} x ${r.height} px, ${r.bytes} bytes, revision ${r.revision}.` }],
    structuredContent: { width: r.width, height: r.height, bytes: r.bytes, revision: r.revision },
  };
}

/** Where a zod issue is, the way an agent wrote it: edits[1].cols */
function issuePath(path: ReadonlyArray<PropertyKey>): string {
  if (path.length === 0) return "arguments";
  return path.map((k, i) => (typeof k === "number" ? `[${k}]` : i === 0 ? String(k) : `.${String(k)}`)).join("");
}

/** The paragraph for a scene that does not draw after the edits: they ARE applied, so this is not an error. */
function editFormulaError(frame: Extract<FrameInfo, { ok: false }>): string {
  const where =
    frame.layerIndex !== undefined
      ? `layer index ${frame.layerIndex} (layer ${frame.layerIndex + 1} in the app)${frame.property ? `, property ${frame.property}` : ""}: `
      : "";
  const named = /\((?:at char|chars) \d/.test(frame.error); // the engine message already says where
  const range = !named && frame.start !== undefined && frame.end !== undefined ? ` (characters ${frame.start}-${frame.end})` : "";
  return `The scene now has a formula error: ${where}${frame.error}${range}. The canvas still shows the last good picture; fix the formula with another edit.`;
}

/** The usage line of each op (at most three, each once) that a refused batch has a problem in; the list of all ops when an op name itself is wrong. */
function usageOfFailingOps(args: unknown, issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey> }>): string {
  const edits = (args as { edits?: unknown } | null)?.edits;
  if (!Array.isArray(edits)) return "";
  const ops = new Set<string>();
  let badOp = false;
  for (const issue of issues) {
    if (issue.path[0] !== "edits" || typeof issue.path[1] !== "number") continue;
    const op = (edits[issue.path[1]] as { op?: unknown } | null)?.op;
    if (isEditOp(op)) ops.add(op);
    else badOp = true;
  }
  const lines = [...ops].slice(0, 3).map((op) => describeEditOp(op as EditOp));
  if (badOp) lines.push(`The ops are: ${EDIT_OPS.join(", ")}.`);
  return lines.length ? `\nUsage:\n${lines.join("\n")}\n(get_edit_reference shows every op.)` : "";
}

/** `args` is `unknown` on purpose: the batch is validated here with the same schema the tab uses, before anything is sent. */
export async function handleLiveApplyEdits(args: unknown, deps: LiveDeps): Promise<ToolResult> {
  const parsed = applyEditsParamsSchema.safeParse(args);
  if (!parsed.success) {
    const problems = parsed.error.issues.slice(0, 5).map((i) => `${issuePath(i.path)}: ${i.message}`);
    return errorResult(`Nothing was sent to the browser: the arguments are not valid. ${problems.join("; ")}${usageOfFailingOps(args, parsed.error.issues)}`);
  }
  if (!deps.bridge.status().enabled) return errorResult(LIVE_OFF_TEXT);
  const { edits, baseRevision } = parsed.data;
  const params: Record<string, unknown> = { edits };
  if (baseRevision !== undefined) params.baseRevision = baseRevision;
  const reply = await deps.bridge.request("apply_edits", params);
  if (!reply.ok) return replyError(deps.bridge, reply.error);
  const r = reply.result as ApplyEditsResult;
  const lines = [`Applied ${r.applied} edit${r.applied === 1 ? "" : "s"}. Revision ${r.revision}.`];
  if (r.warnings.length) lines.push(`Warnings: ${r.warnings.join(" ")}`);
  lines.push(r.frame.ok ? frameLine(r.frame) : editFormulaError(r.frame));
  lines.push(`Use revision ${r.revision} as baseRevision for your next change. The user can undo with the Undo button.`);
  return textResult(lines.join("\n"), r as unknown as Record<string, unknown>);
}

export async function handleLiveSetPreset(args: PresetSourceArgs & { baseRevision?: number }, deps: LiveDeps): Promise<ToolResult> {
  const resolved = resolvePresetSource(args);
  if (!resolved.ok) return failureResult(resolved, PRESET_HINT);
  if (!deps.bridge.status().enabled) return errorResult(LIVE_OFF_TEXT);
  const params: Record<string, unknown> = { preset: JSON.parse(serializePreset(resolved.preset)) as Record<string, unknown> };
  if (args.baseRevision !== undefined) params.baseRevision = args.baseRevision;
  const reply = await deps.bridge.request("set_preset", params);
  if (!reply.ok) return replyError(deps.bridge, reply.error);
  const r = reply.result as SetPresetResult;
  const head = r.frame.ok ? `Applied: the tab now shows the preset (revision ${r.revision}). The user can undo it.` : `Applied, but the new scene has a formula error (revision ${r.revision}).`;
  const lines = [head, frameLine(r.frame)];
  if (r.warnings.length) lines.push(`Warnings: ${r.warnings.join(" ")}`);
  lines.push(`Use revision ${r.revision} as baseRevision for your next change.`);
  return textResult(lines.join("\n"), r as unknown as Record<string, unknown>);
}
