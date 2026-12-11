import { BRIDGE_LIMITS as L, type ApplyEditsParams, type ApplyEditsResult, type FrameInfo, type Method, type ScreenshotResult, type SetPresetResult, type StateResult } from "@gcc/bridge";
import { parsePreset } from "@gcc/core";
import { cellLayerRefusal, sizeWarning, type FrameInput, type FrameResult } from "../evaluate";
import { ExportError } from "../export/errors";
import { frameForExport } from "../export/frameForExport";
import { renderPng } from "../export/png";
import type { Action, AgentOutcome, EditorState } from "../state/editorState";
import { toPreset } from "../state/toPreset";
import { blobToBase64 } from "./base64";
import { BridgeFailure } from "./client";

type DistributiveOmit<T, K extends string> = T extends unknown ? Omit<T, K> : never;
/** An agent action as the hook receives it: the hook adds the request id. */
export type AgentRequest = DistributiveOmit<Extract<Action, { type: "applyAgentPreset" | "applyAgentEdits" }>, "requestId">;

export interface BridgeApi {
  /** The committed editor state and what is derived from it, as of now. */
  snapshot(): { state: EditorState; input: FrameInput; pending: boolean; name: string };
  paused(): boolean;
  /** Dispatches an agent action and resolves with the reducer's outcome for it. */
  runAgent(action: AgentRequest): Promise<AgentOutcome>;
  now(): number;
  createCanvas?: () => HTMLCanvasElement;
}

const PAUSED_TEXT = "The user has paused agent control. Ask them to press Resume in the badge under the picture, then try again.";

/** The frame as the protocol reports it: size and counts when it draws, the first formula error when it does not. */
function frameInfo(input: FrameInput, r: FrameResult): FrameInfo {
  if (r.ok) {
    const { grid, warnings } = r.frame;
    const slow = sizeWarning(grid.cols, grid.rows, input.layers.length);
    return { ok: true, cols: grid.cols, rows: grid.rows, cellLayers: grid.cols * grid.rows * input.layers.length, warnings: slow ? [...warnings, slow] : [...warnings] };
  }
  return {
    ok: false,
    error: r.error,
    ...(r.layerIndex !== undefined ? { layerIndex: r.layerIndex } : {}),
    ...(r.property !== undefined ? { property: r.property } : {}),
    ...(r.formula ? { start: r.formula.start, end: r.formula.end } : {}),
  };
}

const joinErrors = (outcome: Extract<AgentOutcome, { ok: false }>) => outcome.errors.map((e) => e.message).join("; ");

/**
 * The reducer numbers a refused operation 0-based (`index`, or -1 when the result as a whole is not valid);
 * the agent reads "Operation N of M (kind)", counting from 1 like a person would.
 */
function describeEditErrors(outcome: Extract<AgentOutcome, { ok: false }>, edits: readonly { op: string }[]): string {
  if (outcome.code !== "invalid_edit") return joinErrors(outcome);
  return outcome.errors
    .map((e) =>
      e.index !== undefined && e.index >= 0 && e.index < edits.length
        ? `Operation ${e.index + 1} of ${edits.length} (${edits[e.index].op}): ${e.message}`
        : `The scene after these edits is not valid: ${e.message}`
    )
    .join("; ");
}

/** The bridge methods. They read through `api` and change the app only through `api.runAgent`. */
export function createHandlers(api: BridgeApi): (method: string, params: unknown) => Promise<unknown> {
  /** Times of the mutating requests in the last second. */
  let recent: number[] = [];

  const checkMutation = () => {
    if (api.paused()) throw new BridgeFailure("paused", PAUSED_TEXT);
    const now = api.now();
    recent = recent.filter((t) => now - t < 1000);
    if (recent.length >= L.tabMutationsPerSecond) {
      const retryAfterMs = Math.max(1, 1000 - (now - recent[0]));
      throw new BridgeFailure("rate_limited", `Too many changes at once (at most ${L.tabMutationsPerSecond} per second). Wait ${retryAfterMs} ms and try again.`, { retryAfterMs });
    }
    recent.push(now);
  };

  /** The frame for the CURRENT input, evaluated now (the last one is kept while the input is unchanged). */
  const currentFrame = () => {
    const snap = api.snapshot();
    return { snap, frame: frameForExport(snap.input) };
  };

  const getState = (): StateResult => {
    const { snap, frame } = currentFrame();
    const trimmed = snap.name.trim();
    const preset = toPreset(snap.input, trimmed === "" ? undefined : trimmed);
    return {
      revision: snap.state.revision,
      paused: api.paused(),
      name: trimmed === "" ? null : trimmed,
      preset: preset.ok ? (JSON.parse(JSON.stringify(preset.preset)) as Record<string, unknown>) : null,
      presetErrors: preset.ok ? [] : preset.errors,
      frame: frameInfo(snap.input, frame),
      pending: snap.pending,
      undoAvailable: snap.state.agentUndo !== null && snap.state.agentUndo.afterRevision === snap.state.revision,
    };
  };

  const screenshot = async (params: { width?: number; transparent?: boolean }): Promise<ScreenshotResult> => {
    const { snap, frame } = currentFrame();
    if (!frame.ok) throw new BridgeFailure("formula_error", frame.error);
    let png;
    try {
      png = await renderPng(frame.frame, { widthPx: params.width ?? L.screenshot.defaultWidth, transparent: params.transparent === true }, api.createCanvas);
    } catch (err) {
      if (err instanceof ExportError) throw new BridgeFailure("export_failed", err.message);
      throw err;
    }
    if (png.blob.size > L.screenshot.maxBytes) {
      throw new BridgeFailure(
        "too_large",
        `The picture is ${png.blob.size.toLocaleString("en-US")} bytes; the limit is ${L.screenshot.maxBytes.toLocaleString("en-US")}. Ask for a smaller width.`
      );
    }
    const data = await blobToBase64(png.blob);
    return { mimeType: "image/png", data, width: png.width, height: png.height, bytes: png.blob.size, revision: snap.state.revision };
  };

  /**
   * The path both mutating methods share (after the shared `checkMutation`: pause, then rate limit): the reducer
   * action, and the reply built from the committed state (the CURRENT input, evaluated now, not the debounced image on screen).
   * `describeError` turns the reducer's refusal into the text the agent sees.
   */
  const mutate = async (
    action: AgentRequest,
    describeError: (outcome: Extract<AgentOutcome, { ok: false }>) => string
  ): Promise<{ revision: number; applied: number; warnings: string[]; frame: FrameInfo }> => {
    const outcome = await api.runAgent(action);
    if (!outcome.ok) throw new BridgeFailure(outcome.code, describeError(outcome), { currentRevision: outcome.currentRevision });
    const snap = api.snapshot();
    const frame = frameForExport(snap.input);
    return { revision: snap.state.revision, applied: outcome.applied, warnings: outcome.warnings, frame: frameInfo(snap.input, frame) };
  };

  const setPreset = async (params: { preset: Record<string, unknown>; baseRevision?: number }): Promise<SetPresetResult> => {
    checkMutation();
    if (JSON.stringify(params.preset).length > L.maxPresetChars) {
      throw new BridgeFailure("too_large", `The preset is longer than ${L.maxPresetChars.toLocaleString("en-US")} characters.`);
    }
    const parsed = parsePreset(params.preset);
    if (!parsed.ok) throw new BridgeFailure("invalid_preset", `The preset is not valid: ${parsed.errors.join("; ")}`);
    const tooMuch = cellLayerRefusal(parsed.preset.grid.cols, parsed.preset.grid.rows, parsed.preset.layers.length);
    if (tooMuch) throw new BridgeFailure("invalid_preset", `The preset is not valid: ${tooMuch}`);
    const r = await mutate(
      { type: "applyAgentPreset", preset: parsed.preset, ...(params.baseRevision !== undefined ? { baseRevision: params.baseRevision } : {}) },
      joinErrors
    );
    return { revision: r.revision, warnings: r.warnings, frame: r.frame };
  };

  const applyEditsMethod = async (params: ApplyEditsParams): Promise<ApplyEditsResult> => {
    checkMutation();
    return mutate(
      { type: "applyAgentEdits", edits: params.edits, ...(params.baseRevision !== undefined ? { baseRevision: params.baseRevision } : {}) },
      (outcome) => describeEditErrors(outcome, params.edits)
    );
  };

  return async (method, params) => {
    switch (method as Method) {
      case "get_state":
        return getState();
      case "screenshot":
        return screenshot(params as { width?: number; transparent?: boolean });
      case "set_preset":
        return setPreset(params as { preset: Record<string, unknown>; baseRevision?: number });
      case "apply_edits":
        return applyEditsMethod(params as ApplyEditsParams);
      default:
        throw new BridgeFailure("unknown_method", `This tab does not have a method called ${String(method).slice(0, 40)}.`);
    }
  };
}

