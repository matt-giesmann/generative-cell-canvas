import { z } from "zod";
import { EDIT_OPS, editSchema, type EditOp } from "./edits";

/**
 * Usage text for the edit operations, generated from the strict zod schemas in `edits.ts` (field names, types,
 * limits, enums, optionality and `.describe()` text), so that it cannot drift from what is validated. Used by the
 * MCP server's `get_edit_reference` tool and in the error message of a rejected edit.
 *
 * Conditions that span several fields (refinements) are not visible in the schema; `OP_NOTES` says them in words.
 */

const OP_NOTES: Partial<Record<EditOp, string>> = {
  setSlider: "give at least one field besides name",
  setEquation: "give at least one field besides name",
  setPolygon: "give at least one field besides name; points and path not both",
  addPolygon: "give points or path, not both",
  addGuide: "name differs from every slider, equation and guide",
  setGuide: "give at least one field besides name",
  setGrid: "give at least one field",
  setBackground: "give at least one field",
};

interface Prop {
  type?: string;
  enum?: string[];
  const?: string;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
  description?: string;
  items?: Prop;
  additionalProperties?: Prop;
}

const SAFE = Number.MAX_SAFE_INTEGER;

function typeText(p: Prop): string {
  if (p.enum) return p.enum.join("|");
  switch (p.type) {
    case "integer":
    case "number": {
      const lo = p.minimum !== undefined && p.minimum > -SAFE ? p.minimum : undefined;
      const hi = p.maximum !== undefined && p.maximum < SAFE ? p.maximum : undefined;
      const range = lo !== undefined && hi !== undefined ? ` ${lo}..${hi}` : lo !== undefined ? ` >=${lo}` : hi !== undefined ? ` <=${hi}` : "";
      return `${p.type === "integer" ? "int" : "number"}${range}`;
    }
    case "string":
      return p.maxLength !== undefined ? `string (max ${p.maxLength} chars)` : "string";
    case "boolean":
      return "boolean";
    case "array": {
      const n = p.minItems !== undefined || p.maxItems !== undefined ? ` (${p.minItems ?? 0} to ${p.maxItems ?? "any"})` : "";
      return `array of ${p.items?.type === "array" ? "[x, y]" : typeText(p.items ?? {})}${n}`;
    }
    case "object":
      return `object name -> ${typeText(p.additionalProperties ?? {})}`;
    default:
      return p.type ?? "any";
  }
}

function schemaOf(op: EditOp) {
  return editSchema.options.find((s) => (s as unknown as { shape: { op: { value: string } } }).shape.op.value === op)!;
}

/** One operation: its name, then each field as `name: type` (a trailing `?` on the name marks an optional field) with the field's own description after a dash, then the note if there is one. */
export function describeEditOp(op: EditOp): string {
  const json = z.toJSONSchema(schemaOf(op), { io: "input" }) as { properties: Record<string, Prop>; required?: string[] };
  const required = new Set(json.required ?? []);
  const fields = Object.entries(json.properties)
    .filter(([k]) => k !== "op")
    .map(([k, p]) => `${k}${required.has(k) ? "" : "?"}: ${typeText(p)}${p.description ? ` - ${p.description}` : ""}`);
  const note = OP_NOTES[op];
  return `${op} { ${fields.join("; ")} }${note ? ` (${note})` : ""}`;
}

/** Every operation, one per line, in `EDIT_OPS` order. */
export function describeEditOps(): string {
  return EDIT_OPS.map(describeEditOp).join("\n");
}

export function isEditOp(value: unknown): value is EditOp {
  return typeof value === "string" && (EDIT_OPS as readonly string[]).includes(value);
}
