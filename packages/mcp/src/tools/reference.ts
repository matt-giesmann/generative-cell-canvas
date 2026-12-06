import { formulaReference, type FormulaReference } from "@gcc/node";
import { errorResult, textResult, type ToolResult } from "../results";

export const REFERENCE_TOPICS = ["all", "functions", "variables", "constants", "properties", "shapes"] as const;
export type ReferenceTopic = (typeof REFERENCE_TOPICS)[number];
export interface ReferenceArgs { topic?: ReferenceTopic }

const num = (n: number | undefined) => (n === undefined ? "" : String(n));

function section(topic: Exclude<ReferenceTopic, "all">, ref: FormulaReference): string {
  switch (topic) {
    case "functions":
      return `Functions (arguments are numbers; there are no others):\n${ref.functions.map((f) => `- ${f.signature}: ${f.description}`).join("\n")}`;
    case "variables":
      return `Variables:\n${ref.variables.map((v) => `- ${v.name}${v.hexOnly ? " (hex grids only; an error on a square grid)" : ""}: ${v.description}`).join("\n")}\n- plus the name of any slider in the preset`;
    case "constants":
      return `Constants:\n${ref.constants.map((c) => `- ${c.name} = ${c.value}: ${c.description}`).join("\n")}`;
    case "properties": {
      const rows = ref.properties.map((p) => {
        const range = p.min !== undefined || p.max !== undefined ? `, range ${num(p.min)} to ${num(p.max)}` : "";
        return `- ${p.name} (default ${p.default}${range}, ${p.unit}): ${p.description}`;
      });
      return `Properties (the keys of a layer's 'formulas' object; empty ones use their default):\n${rows.join("\n")}`;
    }
    case "shapes":
      return `Shapes (a layer's 'shape'):\n${ref.shapes.map((s) => `- ${s.name}${s.usesSides ? " (uses the 'sides' property)" : ""}: ${s.description}`).join("\n")}`;
  }
}

const RULES =
  "Rules: formulas have NO comparison or logical operators (no <, >, ==, &&, ||, ?:); build conditions from min, max, clamp, smoothstep, floor, mod and abs. Anything that is not in these lists is rejected. A layer's 'mask' shows the shape where its value is above 0.5.";

/** get_formula_reference: the formula vocabulary from the library's own tables, as readable text and as structured data. */
export function handleReference(args: ReferenceArgs): ToolResult {
  try {
    const topic = args.topic ?? "all";
    if (!(REFERENCE_TOPICS as readonly string[]).includes(topic)) {
      return errorResult(`Invalid input: unknown topic '${topic}'; the topics are: ${REFERENCE_TOPICS.join(", ")}`);
    }
    const ref = formulaReference();
    const topics: Array<Exclude<ReferenceTopic, "all">> =
      topic === "all" ? ["functions", "variables", "constants", "properties", "shapes"] : [topic];
    const text = [...topics.map((t) => section(t, ref)), ...(topic === "all" ? [RULES] : [])].join("\n\n");
    const structured: Record<string, unknown> = {};
    for (const t of topics) structured[t] = ref[t];
    return textResult(text, structured);
  } catch (err) {
    return errorResult(`Internal error: ${err instanceof Error ? err.message : String(err)}`);
  }
}
