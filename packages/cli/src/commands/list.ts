import {
  describeConstants, describeFunctions, describeProperties, describeShapes, describeVariables, listShippedPresets,
} from "@gcc/node";
import type { ListArgs } from "../args";
import { formatTable } from "../format";
import type { Io } from "../io";

function table(topic: ListArgs["topic"]): { json: unknown; header: string[]; rows: string[][] } {
  switch (topic) {
    case "presets": {
      const items = listShippedPresets().map(({ preset: _preset, ...info }) => info);
      return {
        json: items,
        header: ["SLUG", "NAME", "GRID", "LAYERS", "SLIDERS"],
        rows: items.map((p) => [p.slug, p.name, `${p.grid.kind} ${p.grid.cols} x ${p.grid.rows}`, String(p.layers), String(p.sliders)]),
      };
    }
    case "functions": {
      const items = describeFunctions();
      return { json: items, header: ["SIGNATURE", "DESCRIPTION"], rows: items.map((f) => [f.signature, f.description]) };
    }
    case "variables": {
      const items = describeVariables();
      return {
        json: items,
        header: ["NAME", "SCOPE", "DESCRIPTION"],
        rows: items.map((v) => [v.name, v.hexOnly ? "hex grids" : "all grids", v.description]),
      };
    }
    case "constants": {
      const items = describeConstants();
      return { json: items, header: ["NAME", "VALUE", "DESCRIPTION"], rows: items.map((c) => [c.name, String(c.value), c.description]) };
    }
    case "properties": {
      const items = describeProperties();
      return {
        json: items,
        header: ["NAME", "DEFAULT", "RANGE", "UNIT", "DESCRIPTION"],
        rows: items.map((p) => [
          p.name,
          String(p.default),
          p.min !== undefined && p.max !== undefined ? `${p.min} to ${p.max}` : p.min !== undefined ? `${p.min} or more` : p.max !== undefined ? `up to ${p.max}` : "any",
          p.unit,
          p.description,
        ]),
      };
    }
    case "shapes": {
      const items = describeShapes();
      return { json: items, header: ["NAME", "PROPERTIES", "DESCRIPTION"], rows: items.map((s) => [s.name, s.properties.join(", ") || "-", s.description]) };
    }
  }
}

export async function listCommand(args: ListArgs, io: Io): Promise<number> {
  const { json, header, rows } = table(args.topic);
  await io.stdout.write(args.json ? `${JSON.stringify(json, null, 2)}\n` : formatTable(header, rows));
  return 0;
}
