import type { Preset } from "@gcc/core";
import { failure, findShippedPreset, listShippedPresets, parsePresetText, type Failure } from "@gcc/node";
import { z } from "zod";
import { MCP_MAX_PRESET_CHARS } from "./limits";

/**
 * The input every preset-taking tool shares. Exactly one of the two. (Phase 5c adds a third source here, the
 * preset open in the browser, and every tool that takes a preset gets it.)
 */
export const presetSourceShape = {
  preset: z
    .union([z.string(), z.record(z.string(), z.unknown())])
    .optional()
    .describe("The preset: a JSON object, or a string of JSON text. Give this or 'shipped', not both."),
  shipped: z
    .string()
    .optional()
    .describe("Name or slug of a shipped preset (see list_shipped_presets), for example 'honeycomb-flat'. Give this or 'preset', not both."),
};

export interface PresetSourceArgs {
  preset?: string | Record<string, unknown>;
  shipped?: string;
}

export type PickedSource =
  | { ok: true; via: "shipped"; preset: Preset }
  | { ok: true; via: "inline"; text: string }
  | Failure;

export type ResolvedSource = { ok: true; via: "shipped" | "inline"; preset: Preset } | Failure;

/** The hint printed after a preset that does not parse or validate. */
export const PRESET_HINT = "list_shipped_presets with include_json: true shows complete, valid presets to copy the format from.";

/** Choose between the two inputs and apply the size limit. Does NOT parse inline text (a bad preset is data for validate_preset, a bad request is not). */
export function pickSource(args: PresetSourceArgs): PickedSource {
  const hasPreset = args.preset !== undefined;
  const hasShipped = args.shipped !== undefined;
  if (hasPreset && hasShipped) return failure("invalid", "give either 'preset' or 'shipped', not both");
  if (!hasPreset && !hasShipped) {
    return failure("invalid", "give a preset: either 'preset' (the preset JSON) or 'shipped' (the name or slug of a shipped preset)");
  }
  if (hasShipped) {
    const found = findShippedPreset(args.shipped as string);
    if (!found) {
      const slugs = listShippedPresets().map((p) => p.slug).join(", ");
      return failure("invalid", `no shipped preset named '${args.shipped}'; the shipped presets are: ${slugs}`);
    }
    return { ok: true, via: "shipped", preset: found.preset };
  }
  const text = typeof args.preset === "string" ? args.preset : JSON.stringify(args.preset);
  if (text.length > MCP_MAX_PRESET_CHARS) {
    return failure("limit", `the preset is ${text.length.toLocaleString("en-US")} characters; the limit here is ${MCP_MAX_PRESET_CHARS.toLocaleString("en-US")}`);
  }
  return { ok: true, via: "inline", text };
}

/** `pickSource` plus parsing and the schema check. */
export function resolvePresetSource(args: PresetSourceArgs): ResolvedSource {
  const picked = pickSource(args);
  if (!picked.ok || picked.via === "shipped") return picked;
  const parsed = parsePresetText(picked.text);
  return parsed.ok ? { ok: true, via: "inline", preset: parsed.preset } : parsed;
}
