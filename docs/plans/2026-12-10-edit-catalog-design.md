# Edit-operation catalog on demand: design

Problem: `tools/list` is paid for in every chat that uses the MCP server (25,938 of a self-imposed 26,000 bytes, about 6,500 tokens). Every new edit operation adds its schema and wording to it; `live_apply_edits` alone is about 6.6 KB and its description is at its 1,200-character cap. Raising the budget only makes every chat pay more. Guide paths need three more ops.

## Design (approved)

1. `live_apply_edits` advertises a LOOSE input schema: `edits: [{ op: <one of EDIT_OPS>, ...any other fields }]`, plus `baseRevision`. Its description keeps the batch rules, limits that matter on every call, an example, and the op names; field-by-field documentation leaves it. Each new op costs about its name.
2. A new read tool `get_edit_reference` (optional `op` argument) returns the full usage of one op or all ops: fields, types, limits, and a short note. The text is GENERATED from the strict zod schemas in `@gcc/bridge` (field names, types, `.describe()` text), so it cannot drift.
3. The strict schemas still validate every call on the server (and in the web app). A rejected edit's error message names the failing op and includes that op's usage line, so the agent can recover without an extra lookup.
4. Budget: tighten the `tools/list` test to the new measured size plus modest headroom; add a separate looser cap for the reference tool's output (paid only when used); add a test that every op in `EDIT_OPS` appears in the description and in the reference.

## Cost and risk

The agent may need one extra lookup the first time it uses an unfamiliar op; the op list in the description (and usage in errors) limits that. Measure the real before/after bytes before committing to the whole plan; the expectation is a saving of several KB, comfortably more than the three guide ops need.

## Rejected

Optional toolsets behind flags (common case still pays); continued per-feature wording trims (at the floor).
