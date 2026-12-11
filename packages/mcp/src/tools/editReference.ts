import { describeEditOp, EDIT_OPS, isEditOp } from "@gcc/bridge";
import { errorResult, textResult, type ToolResult } from "../results";

export interface EditReferenceArgs { op?: string }

/** get_edit_reference: the fields, types and limits of one edit operation of live_apply_edits, or of all of them. Generated from the schemas that validate the edits. */
export function handleEditReference(args: EditReferenceArgs): ToolResult {
  try {
    if (args.op !== undefined && !isEditOp(args.op)) {
      return errorResult(`Invalid input: unknown op '${args.op}'; the ops are: ${EDIT_OPS.join(", ")}`);
    }
    const ops = args.op === undefined ? [...EDIT_OPS] : [args.op];
    const usage = ops.map((op) => ({ op, usage: describeEditOp(op as (typeof EDIT_OPS)[number]) }));
    const head = "Edit operations for live_apply_edits. Each edit is an object with \"op\" plus the fields below; a field marked ? is optional, all others are required. Layer indices are 0-based.";
    return textResult(`${head}\n${usage.map((u) => u.usage).join("\n")}`, { ops: usage });
  } catch (err) {
    return errorResult(`Internal error: ${err instanceof Error ? err.message : String(err)}`);
  }
}
