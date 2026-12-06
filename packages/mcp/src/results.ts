import type { Failure, FailureKind } from "@gcc/node";

export interface TextBlock { type: "text"; text: string }
export interface ImageBlock { type: "image"; data: string; mimeType: "image/png" }

/**
 * What a tool handler returns. Structurally the MCP `CallToolResult` (the index signature is what lets it be
 * handed to the SDK); handlers never import the SDK.
 */
export interface ToolResult {
  [key: string]: unknown;
  content: Array<TextBlock | ImageBlock>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

export function textResult(text: string, structuredContent?: Record<string, unknown>): ToolResult {
  return { content: [{ type: "text", text }], ...(structuredContent ? { structuredContent } : {}) };
}

/** A failed call (the request could not be done), as the protocol wants it: a normal result with `isError`. */
export function errorResult(text: string): ToolResult {
  return { content: [{ type: "text", text }], isError: true };
}

const HEADINGS: Record<FailureKind, string> = {
  invalid: "Invalid input",
  io: "Could not read or write a file",
  limit: "Over a limit",
  evaluate: "A formula could not be evaluated",
  encode: "Could not create the image",
};

const KIND_HINTS: Partial<Record<FailureKind, string>> = {
  evaluate: "Fix the formula and try again. get_formula_reference lists every function, variable and property that formulas may use.",
};

/** The text an agent should see for a library failure: heading, the library's own sentences, one recovery hint. */
export function failureResult(f: Failure, hint?: string): ToolResult {
  const heading = HEADINGS[f.kind];
  const body =
    f.errors.length === 1
      ? `${heading}: ${f.errors[0]}`
      : `${heading} (${f.errors.length} problems):\n${f.errors.map((e) => `- ${e}`).join("\n")}`;
  const extra = hint ?? KIND_HINTS[f.kind];
  return errorResult(extra ? `${body}\n${extra}` : body);
}
