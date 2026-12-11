# Edit catalog on demand Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Make the cost of `tools/list` independent of the number of edit ops.
**Architecture:** see `2026-12-10-edit-catalog-design.md`. Files: `packages/bridge/src/edits.ts`, `packages/mcp/src/server.ts`, `packages/mcp/src/tools/` (new reference tool), `packages/mcp/src/mcp.spawn.test.ts`, `packages/mcp/README.md`.
**Tech Stack:** TypeScript, zod, MCP SDK, Vitest. Per-file tests: `pnpm exec vitest run <files> < /dev/null`, check exit status directly.

### Task 1: Baseline and usage generator
- Record baseline `tools/list` bytes in total and per tool (script or test helper; do not commit throwaway scripts).
- Add a generator in `@gcc/bridge` (e.g. `describeEditOp(op)` / `describeEditOps()`), built from the strict zod schemas (field names, types, enums, optionality, `.describe()` text), with tests: every op in `EDIT_OPS` has usage; usage mentions each field; output is deterministic. Commit `feat(bridge): generated usage text for edit operations`.

### Task 2: Loose tool schema, reference tool, errors with usage
- `live_apply_edits`: loose input schema (op enum + passthrough fields), shorter description (rules, limits, example, op names), strict validation in the handler with errors that include the failing op's usage. New tool `get_edit_reference` (optional `op`). Keep the web app's strict validation unchanged. Tests: loose list accepted by the schema and rejected by strict validation with usage in the message; reference output per op and all; spawn test updated: tool count, tightened `TOOLS_LIST_BUDGET_BYTES` (measured + about 500 bytes) with history comment, reference output cap, every `EDIT_OPS` name in the description and in the reference. Report bytes before and after. Update the server INSTRUCTIONS/guide text to mention get_edit_reference. Commit `feat(mcp): edit operation reference on demand`.

### Task 3: Docs and verification
- `packages/mcp/README.md` (tools list incl. get_edit_reference, how to look up ops), root README mention if tools are listed, docs/TODO.md note (cost per op now ~name; budget history), design doc 'As built' with before/after bytes per tool. Run root `pnpm typecheck` and package tests (mcp spawn tests flaky under load: rerun alone; web with `--maxWorkers=3` if run). Commit `docs: edit catalog on demand`. Do not merge or push.
