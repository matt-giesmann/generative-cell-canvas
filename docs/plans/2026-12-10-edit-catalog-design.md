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

## As built

Measured on the built bundle, `JSON.stringify` of each tool in `tools/list`:

| Tool | Before | After |
|---|---|---|
| validate_preset | 1,970 | 1,970 |
| render_preset | 2,502 | 2,502 |
| list_shipped_presets | 1,383 | 1,383 |
| get_formula_reference | 1,606 | 1,606 |
| save_preset | 1,674 | 1,674 |
| list_saved_presets | 1,484 | 1,484 |
| load_preset | 1,308 | 1,308 |
| live_connect_link | 1,321 | 1,321 |
| live_get_state | 1,315 | 1,315 |
| live_screenshot | 1,094 | 1,094 |
| live_set_preset | 1,726 | 1,726 |
| live_apply_edits | 8,532 | 2,567 |
| get_edit_reference (new) | - | 1,225 |
| **Total** | **25,938** | **21,199** |

Saving 4,739 bytes (about 18 percent). The server instructions grew by 48 bytes (1,223 to 1,271; they are not part of tools/list). `get_edit_reference` for all 19 ops answers with 5,913 bytes of JSON (2,706 characters of text plus a structured copy), paid only when used. Budgets in `mcp.spawn.test.ts`: tools/list 21,750, reference 7,000.

Deviations: the op enum is advertised in the loose schema as well as named in the description (the description is kept as the readable list and for the drift test). The few cross-field conditions (give at least one field, points or path) are not visible in the zod schemas, so `editUsage.ts` carries a short `OP_NOTES` table for them.
