# Phase 5b: The `gcc-canvas-mcp` MCP Server Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A local MCP (Model Context Protocol) server, over stdio, that lets a chat agent (Claude Code first) work with Generative Cell Canvas presets: `validate_preset`, `render_preset` (returns the PNG as an MCP image content block, optionally the SVG as text; takes preset JSON or a shipped preset name; width, transparent and seed options), `list_shipped_presets`, `get_formula_reference` (functions, variables, constants, properties, shapes), `save_preset` (writes a preset file into one configured folder), and `list_saved_presets` and `load_preset` (find and read back what was saved there, so an agent can continue work from an earlier session). All logic that is not MCP plumbing already exists in `@gcc/node`; the new package is a thin shell: input schemas, limits that suit a chat tool, result shaping, path-safe saving, and process wiring. The live link to the open browser tab is OUT of scope (it becomes Phase 5c; see the closing section).

**Architecture:** One new package, `packages/mcp` (`@gcc/mcp`, bin `gcc-canvas-mcp`), bundled by Vite SSR into ONE ESM file, `packages/mcp/dist/mcp.js`, exactly like the CLI: `@gcc/core`, `@gcc/node` (raw `.ts`), mathjs and zod are bundled from source; the native `@napi-rs/canvas` and the MCP SDK packages stay external and are resolved from `packages/mcp/node_modules` at run time. Tool handlers are plain functions (`handleRender(args)` returns a `ToolResult`), unit-tested without any MCP machinery; `server.ts` only registers them with zod schemas; `mcp.ts` is the process entry (config, stdout discipline). Integration tests spawn the built bundle and talk to it with the official SDK client over stdio.

**Tech Stack:** Node 22.12+, TypeScript, Vitest, Vite 8 (build only), the official MCP TypeScript SDK **v2** (`@modelcontextprotocol/server` for the server, `@modelcontextprotocol/client` as a dev dependency for tests), zod 4, `@napi-rs/canvas` (already used by `@gcc/node`).

**Branch:** `phase-5b-mcp` (created by the controller from `master` after this plan is committed).

---

## Notes that apply to every task

- Repo: `C:\Users\mgiesman\Documents\Projects\generative-cell-canvas`. Needs Node 22.12+. `nvm use` does NOT work in this shell. Put this at the start of EVERY Bash call: `export PATH="/c/Users/mgiesman/AppData/Local/nvm/v22.22.3:/c/Users/mgiesman/AppData/Roaming/npm:$PATH"`. Bash cwd resets between calls, so also prefix every command with `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas &&`, and run pnpm with `< /dev/null`. The first pnpm run in a session is slow; wait for it. There is no python in the shell; use `node` (for example `node -e`) for any scripting. Do not use bash heredocs to write files; use the Write and Edit tools. Git Bash does not convert `/c/...` paths for Node: pass Windows paths (`C:\Users\...`) or relative paths to anything that is a Node program.
- **Registry.** `.npmrc` points at `https://registry.npmjs.org/` (public). Task 1 Step 1 checks that the three new packages resolve. If a command fails with a network error, STOP and tell the controller; do not edit registry settings and do not read or print `.npmrc` files. When running `npm view` or `npm pack` outside the repo, pass `--registry=https://registry.npmjs.org/` (a different working directory may use another registry and time out).
- Commands: `pnpm test` (all), `pnpm --filter @gcc/mcp test`, one file: `pnpm --filter @gcc/mcp exec vitest run src/path/file.test.ts` (same with `@gcc/node`, `@gcc/cli`, `@gcc/core`, `@gcc/web`), `pnpm typecheck`, `pnpm --filter @gcc/mcp build` (writes `packages/mcp/dist/mcp.js`; `dist` is git-ignored). Baseline before this plan: **325 core, 64 node, 377 web, 76 cli tests**. Every existing test must keep passing and **no file in `packages/core`, `packages/node`, `packages/cli` or `packages/web` is edited by this plan** (a final check: `git diff master --stat` shows only `packages/mcp`, `pnpm-lock.yaml`, `docs`, and the root `package.json` script). Tests have a 30 s timeout (the new package copies the config).
- Commit after each task with the message given and the trailer `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Check `git status --short` before committing. No scratch, probe or temp files in the repo, ever (implementers and reviewers: delete them and run `git status --short` to prove it). Test temp files go to `os.tmpdir()` (`mkdtemp`) and are removed in `afterEach`; manual verification files go to `C:\Users\mgiesman\scratch-gcc-mcp` (outside the repo, deleted in Task 11).
- TDD: write the test, see it fail for the stated reason, implement, see it pass. Where a test could pass without testing anything (path safety, stdout purity, caps, overwrite), the task has a **mutation check**: break the product code on purpose, see the test fail, restore (`git checkout -- <file>`), see it pass. Write the outcome in the commit message body or an "As built" note.
- If you deviate from the plan, update that task's section in this file in the same commit (add an "As built" note).
- **Nothing in this plan's code has been run.** It was written against HEAD `5f78319` and the SDK docs and type declarations (see "Verified while writing" below). Where a call or option could not be confirmed from those, the step says so and says what to do if it is wrong (usually: read the `.d.mts` in `node_modules/@modelcontextprotocol/server/dist` and adapt; record an "As built" note).
- Facts about the code this plan relies on (verified against HEAD `5f78319`):
  - `@gcc/node` (`packages/node/src/index.ts`) exports: `failure`, `buildFrame`, `checkSeed`, `createPresetGrid`, `MIN_SEED`, `MAX_SEED`, `describeEvalError`, `DEFAULT_MAX_CELL_LAYERS` (2,500,000), `describeFsError`, `loadPresetFile`, `MAX_PRESET_CHARS`, `parsePresetText`, `readPresetFileText`, `validatePreset`, `validatePresetText`, `findShippedPreset`, `listShippedPresets`, `describeConstants/Functions/Properties/Shapes/Variables`, `formulaReference`, `checkRenderWidth`, `DEFAULT_RENDER_WIDTH` (1080), `MAX_RENDER_WIDTH` (100000), `MIN_RENDER_WIDTH`, `renderPresetToSvg` (synchronous), `renderPresetToPng` (async), `readPngHeader`, and the types `Failure`, `FailureKind`, `RenderOptions` (`width`, `transparent`, `seed`, `maxCellLayers`), `RenderOutput` (`ok: true`, `format`, `data: Uint8Array`, `width`, `height`, `warnings`), `RenderResult`, `ShippedPresetInfo` (`slug`, `name`, `grid`, `layers`, `sliders`, `preset`), `FormulaReference`, `PngHeader`.
  - `Failure` is `{ ok: false, kind: "invalid" | "io" | "limit" | "evaluate" | "encode", errors: string[] }`; every fallible library function returns `{ ok: true, ... } | Failure` and never throws for expected problems. Messages are complete sentences with no program name.
  - `@gcc/node/testing` (tests only) exports `makePreset`, `evaluateDirect`, `decodePng`, `pixelAt`, `countColors`, `hslToRgb`, `closeTo`.
  - `@gcc/core` exports `serializePreset(preset): string`, `exportSize(grid, widthPx): { width, height }`, `renderSceneToSvg`, `SHIPPED_PRESETS`, `Preset`. Core and node import zod as `import { z } from "zod"` (zod 4.6.7 in the lockfile).
  - `validatePresetText(text)` runs the schema check plus the 2 x 2 formula dry run (`validate` of the CLI). `renderPresetToSvg` puts the preset's name in `<title>`.
  - `packages/web/src/files.ts` has `safeFileName(name, extension = ".gcc.json", fallback = "preset")` (NFKD, strip marks, `[^A-Za-z0-9._-]` to `-`, 60 chars, Windows reserved names). It lives next to DOM code in the web package, so this plan reimplements it (same behaviour, same cases tested) in `packages/mcp/src/safeName.ts`.
  - The CLI pattern to copy: `packages/cli/vite.build.config.ts` (SSR, `noExternal: true`, `external: ["@napi-rs/canvas"]`, target node22; the shebang comes from the ENTRY file, never a `banner`), `src/testing/buildCli.ts` (Vitest `globalSetup` calling Vite's `build()`), `src/testing/helpers.ts` (`CLI_PATH`, temp dirs).
- **Verified while writing this plan** (read from the registry and the published packages; no code was run):
  - `@modelcontextprotocol/sdk` latest is 1.32.2 and its README says it is the **maintenance line** ("bug fixes and security updates for at least six months after the v2 release (2026-07-27)"; it implements the 2025-11-25 spec only). The current stable line is **v2: `@modelcontextprotocol/server` 2.4.0 and `@modelcontextprotocol/client` 2.4.0** (Node >= 20, depends on `zod ^4.2.0` and `@modelcontextprotocol/core`).
  - v2 API (docs at `https://ts.sdk.modelcontextprotocol.io/v2/` and the `.d.mts` files): `import { McpServer } from "@modelcontextprotocol/server"`; `server.registerTool(name, { title?, description, inputSchema: z.object({...}), outputSchema?, annotations? }, async (args, ctx) => result)`; a result is `{ content: [...], structuredContent?, isError? }`; with an `outputSchema` the SDK validates `structuredContent` at run time and `isError: true` results are exempt; a request whose arguments fail the input schema comes back as an ordinary tool result with `isError: true` and text `Input validation error: Invalid arguments for tool <name>: <field>: <reason>`; image block `{ type: "image", data: <base64>, mimeType: "image/png" }`; `registerResource(name, uri, config, cb)` exists. Stdio: `import { serveStdio } from "@modelcontextprotocol/server/stdio"`, `const handle = serveStdio(() => createServer())` (takes a FACTORY, owns the transport, serves 2025-era and 2026-07-28 clients, `handle.close()` tears down; a client closing stdin shuts the connection down by itself). `StdioServerTransport` is still exported from the same subpath for the older wiring. Client side: `import { Client } from "@modelcontextprotocol/client"`, `import { StdioClientTransport, getDefaultEnvironment } from "@modelcontextprotocol/client/stdio"` (the package root does not export the stdio transport); `StdioServerParameters` is `{ command, args?, env?, stderr?, cwd?, maxBufferSize? }`, stderr defaults to `"inherit"` (use `"pipe"` in tests and read `transport.stderr`). The v1 variadic `.tool()` and raw-shape input are deprecated; the docs say a tool with no parameters uses `z.object({})`. The docs say zod below 4.2 loses `.describe()` text in the generated JSON Schema; the repo's zod 4.6.7 is fine.
  - Not confirmed from the docs (check in Task 1 and fix with an "As built" note if wrong): the `instructions` option of the `McpServer` constructor (second argument), `getDefaultEnvironment` being a public export, `client.callTool({ name, arguments })` returning `{ content, structuredContent, isError }` and `client.listTools()` returning `{ tools: [{ name, description, inputSchema, annotations }] }`, and `z.looseObject`.

## File structure

New package `packages/mcp` (`@gcc/mcp`, bin `gcc-canvas-mcp`):
- `package.json`, `tsconfig.json`, `vitest.config.ts`, `vite.build.config.ts`, `README.md`
- `src/mcp.ts`: entry (shebang, stdout discipline, calls `main`). `src/main.ts`: `main(argv, env)`: config, `serveStdio`. `src/config.ts` (+ test): `parseConfig`, `USAGE`, `Config`. `src/version.ts`.
- `src/limits.ts`: every number that is specific to a chat tool.
- `src/results.ts` (+ test): `ToolResult`, `textResult`, `errorResult`, `failureResult`.
- `src/source.ts` (+ test): the shared "preset JSON or shipped name" input: `presetSourceShape`, `pickSource`, `resolvePresetSource`.
- `src/guide.ts` (+ test): `PRESET_SKELETON`, `buildFormulaGuide()` (text for tool descriptions, generated from the library so it cannot drift).
- `src/safeName.ts` (+ test): `safePresetFileName`.
- `src/tools/validate.ts`, `render.ts`, `list.ts`, `reference.ts`, `save.ts`, `saved.ts` (`handleListSaved`, `handleLoad`) (each with a `.test.ts`): handlers, no MCP imports.
- `src/server.ts`: `createServer(config)`: registers the seven tools (schemas, annotations, instructions).
- `src/testing/buildMcp.ts` (Vitest `globalSetup`: builds `dist/mcp.js`), `src/testing/helpers.ts` (`MCP_PATH`, `connect()`, `makeTempDir`, raw JSON-RPC helper).
- `src/mcp.spawn.test.ts`: integration tests over stdio against the built bundle.

Root: `package.json` gets one script (`gcc-mcp`). Docs: `packages/mcp/README.md` and the design doc (Task 12).

## Design decisions made in this plan

- **SDK: the official TypeScript SDK, v2 (`@modelcontextprotocol/server` + `@modelcontextprotocol/client`), not `@modelcontextprotocol/sdk` 1.x.** The registry's `latest` tag for `@modelcontextprotocol/sdk` is still 1.32.2, so `npm install @modelcontextprotocol/sdk` is what most tutorials (and an unattended agent) would pick; but its own README declares it the maintenance line for the 2025-11-25 spec, and v2 is "the current stable release" for the 2026-07-28 spec, with `serveStdio` serving both eras. A new package started today should be on the supported line; v1's only advantage (more tutorials) does not matter when the docs are fetchable. v2 depends on `zod ^4.2.0`; the repo has 4.6.7, so there is one zod major in the workspace. Risks and how the plan contains them: (1) the API is newer and less familiar, so Task 1 is a gate that exercises exactly what the plan needs (register, list, call, structured content, descriptions surviving, bundling) before anything else is built; (2) if a v2 detail differs from this plan, the fix is local (`server.ts`, `mcp.ts`, `testing/helpers.ts`); the handlers do not import the SDK at all, so a fall back to 1.x would touch only those three files.
- **Transport: stdio only.** The server is a local child process of the chat host (Claude Code, Claude Desktop, any MCP host), which is the model for a tool that reads and writes local files and uses a native module. Streamable HTTP would need ports, authentication and origin checks for no gain. `serveStdio(() => createServer(config))` is used instead of hand-wiring `StdioServerTransport`: it is the documented way in v2 and lets the server answer both protocol eras.
- **Package: `packages/mcp`, name `@gcc/mcp`, bin `gcc-canvas-mcp`** (one bin only; unlike the CLI there is no short alias, because nobody types it). It depends on `@gcc/node` and `@gcc/core`, never on `@gcc/cli`.
- **Bundling: one Vite SSR bundle, `dist/mcp.js`, with the SDK and `@napi-rs/canvas` external.** `@gcc/core` and `@gcc/node` export raw `.ts`, so they MUST be bundled (a plain `node` cannot load them); the Vite SSR config from the CLI does it with no new tool. The SDK, by contrast, is a normal published ESM package with its own dependency tree (ajv, jose, eventsource, cross-spawn ...) that works unmodified under Node, so bundling it only makes the file larger and risks CJS/ESM shims for no gain; it is a runtime `dependency` and resolved from `packages/mcp/node_modules`, like the native canvas. zod is bundled inside our file (core needs it there); the SDK's own zod is a separate copy, which is fine because the SDK reads schemas through the Standard Schema interface (`~standard`), not `instanceof`. Task 1 proves all of this with real runs (bundle imports, schemas with descriptions in `tools/list`, tool call, PNG from the bundle). Fallback if Rolldown cannot leave the SDK external: remove `external` for it and bundle the SDK too (`noExternal: true` already allows that), record it. Alternative considered and rejected: running `.ts` through `tsx` or `--experimental-strip-types` (same reasons as in 5a: extension-less relative imports in core, a new dependency, slower startup).
- **Configuration of the save folder: `--preset-dir <absolute folder>` argument, or the `GCC_PRESET_DIR` environment variable; the argument wins.** Hosts pass both easily (`claude mcp add ... -e GCC_PRESET_DIR=...` or `args` in `.mcp.json`). The path must be absolute (a relative path would depend on the host's working directory, which differs between hosts); a relative value is a startup error (exit 2, message on stderr). The folder is created on first save if missing. **Unset means saving is refused**, not defaulted to the working directory or the home folder: `save_preset` stays registered (so the tool list is stable and the agent gets an actionable message) and returns an `isError` result that says how to enable it. The tool description also says whether saving is on, because it is built from the config. No other configuration exists (YAGNI): limits are constants in `limits.ts`.
- **Save safety (all enforced in one function and tested with hostile inputs):** the file name is never a path: it is passed through `safePresetFileName` (letters, digits, `.`, `_`, `-` only; at most 60 characters; Windows reserved device names prefixed; extension forced to `.gcc.json`, any `.json`/`.gcc.json` the caller typed is stripped first), so `../../x`, `a\b`, `C:\x`, `nul` and non-ASCII names cannot leave the folder; a defensive check asserts `dirname(resolve(target)) === presetDir` anyway; **no overwrite unless `overwrite: true`** (the default write uses the `wx` flag, so a file appearing between a check and the write is also not replaced); an overwrite goes through a temp file in the same folder and `rename`, so a crash leaves the old file intact and a symlink in the target place is replaced, never followed; a target that exists and is not a regular file (directory, symlink) is refused; the preset must pass `validatePreset` (formulas compile) and the serialised text must be at most 1,000,000 characters (a normal preset is a few KB; the schema's worst case is under 1 MB). Saving the same preset twice never creates a second copy unless asked: the second call returns the "already exists" error naming the file. The reported path is the full path so the user can find it.
- **Render limits for a chat tool (in-band base64), all lower than the CLI's and all provisional until Task 11 measures them:**

  | limit | MCP value | CLI / library value | why |
  |---|---|---|---|
  | default width | 800 px | 1080 | smaller payload by default |
  | max width | 1600 px | 100,000 (CLI refuses at 16,384 side) | hosts downscale images they show the model to roughly 1.5k px on the long side, so more pixels cost bytes and time and buy nothing the agent can see |
  | max pixels (width x height) | 3,000,000 (was 2,560,000; Task 11) | 134 megapixels | tall grids: width alone does not bound the image |
  | max PNG bytes | 2,000,000 (about 2.7 MB of base64) | none | the whole image travels inside one JSON-RPC message; also keeps well under host limits on tool output |
  | max cell-layers (PNG) | 250,000 | 2,500,000 | about 2.5 s and 200 MB per call (5a table: 490,000 cell-layers took 4.5 s); the web itself caps at 10,000 cells |
  | max cell-layers (SVG) | 10,000 | 2,500,000 | SVG needs about 20 times its size in RAM and its text goes into the chat context (about 60 bytes per cell-layer, so 10,000 is about 600 KB) |
  | max SVG characters | 1,000,000 | none | same reason; a checked post-condition |
  | max preset text in | 1,000,000 characters | 5,000,000 | an agent writes presets by hand; they are small |

  Core's own risk checks still run inside the library (`describeExportRisk` blocks above 16,384 px / 134 MP, `describeSvgRisk` blocks above about 200 MB) and their messages pass through unchanged; the MCP limits are stricter and come first. A request over a limit is a tool result with `isError: true` and one plain sentence that names the limit and what to change, never a protocol error. Rendering is synchronous CPU work and blocks the server's event loop while it runs (about 2.5 s at the cap): acceptable for one local client; a worker thread is a recorded follow-up, not 5b.
- **Reading back what was saved: `list_saved_presets` and `load_preset` (added at the user's request, 2026-12-06).** Without them an agent could write presets but never find or reopen them in a later session. They use the same configured folder and the same rules as `save_preset`, with one deliberate difference. `list_saved_presets` (no arguments) lists `*.json` and `*.gcc.json` files directly inside the folder (not recursive), sorted by name, at most 200, reporting file name, preset name, grid, layer and slider counts and size; a file that does not parse is listed as invalid with its first problem rather than failing the call; files over 100,000 bytes are listed without being opened; folders, links, temp files (leading dot) and names with unsafe characters are ignored; a folder that does not exist yet is "nothing saved yet", not an error; an unset folder is an `isError` result saying how to configure it. `load_preset` (`fileName`) reads one file and returns the normalised preset JSON as text plus `structuredContent` (`fileName`, `path`, `name`, `bytes`, `json`), validated through the library (schema and formulas) and capped at 1,000,000 characters. **Name rule: `save_preset` sanitises a name (it creates a file and reports the final name); `load_preset` refuses any name that is not already a plain safe name** (it selects an existing file, and loading a different file than the one named would be worse than an error): the name, minus an optional `.gcc.json` or `.json`, must equal what `safePresetFileName` would produce, so `../x`, absolute paths, drive letters, `name:stream`, device names, over-long names and anything with a separator are refused, and the error says what save would have made of it. Candidates are `<stem>.gcc.json` then `<stem>.json`, both built by joining the stem to the configured folder, checked to be directly inside it, `lstat`ed and required to be regular files. Consequence, documented: files put into the folder by hand under other names are neither listed nor loadable.
- **Tool surface (seven tools, no resources, no prompts).** Names are snake_case verbs on a preset with no server prefix (Claude Code shows them as `mcp__gcc-canvas__render_preset`, so a prefix would only repeat itself). Input: the shared `preset` (a JSON object OR a string of JSON text, because agents do both) and `shipped` (a slug or full name) pair, exactly one required (`source.ts`). Outputs always carry BOTH a human text block and `structuredContent` with an `outputSchema`, so a host that reads one or the other gets the same facts. `validate_preset` reports an invalid preset as a normal result with `valid: false` and the error list (that is its job; the call itself did not fail); a request that cannot be understood (neither or both of `preset` and `shipped`, unknown shipped name, text too large) is `isError`. `render_preset` returns an image block, then a text summary, then (only when `svg: true`) the SVG markup as a third text block. If the SVG part is refused but the PNG worked, the PNG is returned with `svgIncluded: false` and a warning (partial success beats wasting a render); if the PNG is refused the call is `isError`. `list_shipped_presets` returns slug, name, grid, layers, sliders per preset and, with `include_json: true`, the full preset JSON (the best format example an agent can get). `get_formula_reference` takes an optional `topic` (`functions | variables | constants | properties | shapes | all`, default `all`). `save_preset`, `list_saved_presets` and `load_preset` are described above (the last two are read-only tools; `save_preset` carries `destructiveHint: true` because `overwrite` exists). **Resources and prompts: not in 5b.** A resource such as `gcc://formula-reference` would duplicate `get_formula_reference`, hosts surface resources for users to attach by hand rather than for the model to discover, and Claude Code's tool-first behaviour means a tool is what actually gets used; prompts would encode a workflow nobody has asked for. The `instructions` string of the server gives the workflow (reference, validate, render, save, and listing and loading earlier work) in a few lines instead. Revisit when 5c exists.
- **Tool descriptions teach the formula language.** `render_preset` and `validate_preset` descriptions embed a short guide built at start-up by `buildFormulaGuide()` from `describeFunctions/Variables/Constants/Properties`: variables and functions with their one-line descriptions, `fillHue` etc. property names, the rule that **there are no comparison or logical operators** (no `<`, `>`, `==`, `&&`, `?:`; build conditions from `min`, `max`, `clamp`, `smoothstep`, `floor`, `mod`, `abs`), that anything that is not in the lists is rejected, and that a layer's `mask` shows the shape when above 0.5. It also embeds `PRESET_SKELETON`, a tiny valid preset that a test parses and validates, so the example in the description can never rot. Generating the guide from the library is the point: a hand-written list would drift the day a function is added.
- **stdout discipline.** In stdio MCP, stdout carries ONLY protocol messages; one stray byte breaks the host's parser. Rules: (1) nothing in `packages/mcp/src` calls `console.log`, `console.info` or `process.stdout.write` (a test greps the sources; `@gcc/node` already has no console use); (2) diagnostics go through `log()` in `src/log.ts` (writes to `process.stderr`); (3) the entry file, before anything else, rebinds `console.log`, `console.info` and `console.debug` to `console.error` as a net for dependencies; (4) `uncaughtException` and `unhandledRejection` are logged to stderr and exit 1; (5) an integration test spawns the real bundle, does a raw JSON-RPC session and asserts that every line on stdout parses as JSON-RPC, and a mutation check proves the test can fail. `--help` and `--version` print to stdout and exit (not serving), which is allowed because no host calls them.
- **Error mapping.** `Failure.kind` becomes a heading plus the library's own sentences (`invalid` "Invalid input", `io` "Could not read or write a file", `limit` "Over a limit", `evaluate` "A formula could not be evaluated", `encode` "Could not create the image"), one bullet per error when there are several, and a one-line hint where it helps an agent recover (for `evaluate`: fix the formula, see `get_formula_reference`; for a bad preset: see `list_shipped_presets` with `include_json`). Every handler body is wrapped so an unexpected exception becomes an `isError` result `Internal error: ...` (logged to stderr with the stack) instead of an opaque protocol error. Protocol errors remain only for things the SDK owns (unknown tool name, malformed JSON-RPC).
- **Door left open for 5c (the browser bridge), without building any of it.** Handlers take plain arguments and a small `deps` object, so a bridge is one more optional dependency; tool registration is one `registerXTool` call per tool in `server.ts`, so 5c adds tools next to them; `source.ts` is the single place a preset is resolved, so 5c adds a third source (the preset currently open in the browser) there and every tool that takes a preset gets it; the seven tool names are stateless verbs on a preset, and 5c's tools would be about the live session (for example `get_browser_preset`, `show_in_browser`) rather than overloads of these; the server is built by a factory (`createServer(config)`), which is also what `serveStdio` wants and where a WebSocket listener's lifecycle would hook in; and `list_shipped_presets`, `get_formula_reference` and the limits would be unchanged.
- **Decisions the user made (2026-12-06) that this plan implements as stated:** 5b = (1) `validate_preset` and `render_preset` (PNG as an image content block, optional SVG as text, preset JSON or shipped name, width/transparent/seed options), (2) list shipped presets and the formula reference (functions, variables, constants, properties, shapes), (3) save a preset to a configured folder on disk; and, added later the same day, `list_saved_presets` and `load_preset` (list and read back saved presets from that folder, same safety rules, size-capped); the websocket bridge to the open browser tab is a separate Phase 5c.

---

### Task 1: The `@gcc/mcp` package skeleton and the SDK gate

**Files:**
- Create: `packages/mcp/package.json`, `tsconfig.json`, `vitest.config.ts`, `vite.build.config.ts`, `src/version.ts`, `src/server.ts` (temporary `ping` tool), `src/mcp.ts` (temporary entry), `src/testing/buildMcp.ts`, `src/testing/helpers.ts`, `src/mcp.spawn.test.ts`
- Modify: `pnpm-lock.yaml` (by pnpm), root `package.json` (script)

This task proves the risky parts, with throwaway product code that later tasks replace: the packages install from the registry, the bundle runs under plain `node` with the SDK and the native canvas external, `tools/list` carries the schema descriptions, a tool call returns structured content and an image, and a client can talk to it over stdio.

- [ ] **Step 1: Check the registry.** `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm view @modelcontextprotocol/server version < /dev/null` (expected `2.4.0` or a newer 2.x), the same for `@modelcontextprotocol/client` and `zod` (expected 4.x). If it fails with a network error, STOP and report. If the server or client version is now 3.x or later, or the 1.x line has been un-deprecated, STOP and ask the controller before choosing (the decision above is about the 2.x line).

- [ ] **Step 2: Create the package files.**

`packages/mcp/package.json` (the three registry dependencies are added by pnpm in Step 3; the workspace ones are written here):

```json
{
  "name": "@gcc/mcp",
  "version": "0.1.0",
  "private": true,
  "description": "MCP server for Generative Cell Canvas: validate and render presets, list the shipped presets and the formula reference, save presets to a folder.",
  "type": "module",
  "bin": {
    "gcc-canvas-mcp": "dist/mcp.js"
  },
  "engines": {
    "node": ">=22.12"
  },
  "scripts": {
    "build": "vite build --config vite.build.config.ts",
    "dev": "vite build --config vite.build.config.ts --watch",
    "test": "vitest run",
    "typecheck": "tsc --noEmit -p ."
  },
  "dependencies": {
    "@gcc/core": "workspace:*",
    "@gcc/node": "workspace:*"
  },
  "devDependencies": {
    "@types/node": "^22.20.7",
    "vite": "^8.4.1",
    "vitest": "^5.1.2"
  }
}
```

`packages/mcp/tsconfig.json`:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "lib": ["ES2022"], "types": ["node"] },
  "include": ["src", "vite.build.config.ts", "vitest.config.ts"]
}
```

`packages/mcp/vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    testTimeout: 30000,
    // Build dist/mcp.js once before the run so the spawn tests exercise the real bundle.
    globalSetup: ["./src/testing/buildMcp.ts"],
  },
});
```

`packages/mcp/vite.build.config.ts`:

```ts
import { defineConfig } from "vite";

// One ESM file for Node 22. Core, mathjs, zod and @gcc/node are bundled from source (they export raw .ts). The
// native canvas module and the MCP SDK packages stay external and are resolved from node_modules at run time.
// The `#!/usr/bin/env node` line comes from the entry file (src/mcp.ts): do not add a `banner`.
export default defineConfig({
  ssr: { noExternal: true, external: ["@napi-rs/canvas"], target: "node" },
  build: {
    ssr: "src/mcp.ts",
    target: "node22",
    outDir: "dist",
    emptyOutDir: true,
    minify: false,
    sourcemap: false,
    rollupOptions: {
      // ssr.external takes plain names only; the SDK has several subpaths (/stdio, ...), hence a pattern here.
      external: [/^@modelcontextprotocol\//],
      output: { format: "es", entryFileNames: "mcp.js" },
    },
  },
});
```

`packages/mcp/src/version.ts`:

```ts
/** Keep equal to `version` in package.json (a test checks). */
export const VERSION = "0.1.0";
```

`packages/mcp/src/testing/buildMcp.ts`:

```ts
import { fileURLToPath } from "node:url";
import { build } from "vite";

/** Vitest globalSetup: bundle the server into dist/mcp.js before any test runs. */
export default async function setup(): Promise<void> {
  await build({
    root: fileURLToPath(new URL("../..", import.meta.url)),
    configFile: fileURLToPath(new URL("../../vite.build.config.ts", import.meta.url)),
    logLevel: "warn",
  });
}
```

`packages/mcp/src/testing/helpers.ts`:

```ts
import { spawn } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/client/stdio";

/** The bundle the build step writes; the spawn tests run it with the current Node binary. */
export const MCP_PATH = fileURLToPath(new URL("../../dist/mcp.js", import.meta.url));

export async function makeTempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), "gcc-mcp-"));
}

export interface Connected {
  client: Client;
  /** Everything the server wrote to stderr so far. */
  stderr(): string;
  close(): Promise<void>;
}

/** Start the built server as a child process and connect an SDK client to it over stdio. */
export async function connect(opts: { args?: string[]; env?: Record<string, string>; cwd?: string } = {}): Promise<Connected> {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [MCP_PATH, ...(opts.args ?? [])],
    env: { ...getDefaultEnvironment(), ...opts.env },
    cwd: opts.cwd,
    stderr: "pipe",
  });
  const chunks: string[] = [];
  transport.stderr?.on("data", (c: Buffer | string) => chunks.push(String(c)));
  const client = new Client({ name: "gcc-test-client", version: "0.0.0" });
  await client.connect(transport);
  return { client, stderr: () => chunks.join(""), close: () => client.close() };
}

export interface RawSession {
  /** Send one JSON-RPC message (a line). */
  send(message: unknown): void;
  /** Resolves with the next JSON-RPC response whose `id` matches (after reading and recording every stdout line). */
  response(id: number): Promise<Record<string, unknown>>;
  /** Every raw stdout line seen so far. */
  lines(): string[];
  stderr(): string;
  /** Close stdin and wait for the process to exit; resolves with the exit code. */
  end(): Promise<number>;
  kill(): void;
}

/** Talk to the built server with hand-written JSON-RPC lines, to inspect exactly what is on stdout. */
export function rawSession(opts: { args?: string[]; env?: Record<string, string> } = {}): RawSession {
  const child = spawn(process.execPath, [MCP_PATH, ...(opts.args ?? [])], {
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...getDefaultEnvironment(), ...opts.env },
  });
  const lines: string[] = [];
  const err: Buffer[] = [];
  let pending = "";
  const waiting = new Map<number, (m: Record<string, unknown>) => void>();
  const seen = new Map<number, Record<string, unknown>>();
  child.stdout.on("data", (chunk: Buffer) => {
    pending += chunk.toString("utf8");
    let nl: number;
    while ((nl = pending.indexOf("\n")) >= 0) {
      const line = pending.slice(0, nl).replace(/\r$/, "");
      pending = pending.slice(nl + 1);
      if (line === "") continue;
      lines.push(line);
      try {
        const message = JSON.parse(line) as Record<string, unknown>;
        if (typeof message.id === "number") {
          seen.set(message.id, message);
          waiting.get(message.id)?.(message);
        }
      } catch {
        // not JSON: the test that looks at lines() reports it
      }
    }
  });
  child.stderr.on("data", (c: Buffer) => err.push(c));
  child.stdin.on("error", () => undefined);
  return {
    send: (message) => void child.stdin.write(`${JSON.stringify(message)}\n`),
    response: (id) =>
      new Promise((resolve) => {
        const have = seen.get(id);
        if (have) resolve(have);
        else waiting.set(id, resolve);
      }),
    lines: () => lines,
    stderr: () => Buffer.concat(err).toString("utf8"),
    end: () =>
      new Promise((resolve) => {
        child.on("close", (code) => resolve(code ?? -1));
        child.stdin.end();
      }),
    kill: () => void child.kill(),
  };
}
```

`packages/mcp/src/server.ts` (TEMPORARY: replaced in Task 9):

```ts
import { findShippedPreset, renderPresetToPng } from "@gcc/node";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

export function createServer(): McpServer {
  const server = new McpServer({ name: "gcc-canvas", version: "0.1.0" });
  server.registerTool(
    "ping",
    {
      description: "Gate tool: renders a tiny PNG with the native canvas and echoes the text.",
      inputSchema: z.object({ text: z.string().describe("Text to echo") }),
      outputSchema: z.object({ echoed: z.string(), pngBytes: z.number() }),
    },
    async ({ text }) => {
      const preset = findShippedPreset("noise-field")!.preset;
      const png = await renderPresetToPng(preset, { width: 32 });
      if (!png.ok) return { content: [{ type: "text" as const, text: png.errors.join("; ") }], isError: true };
      return {
        content: [
          { type: "image" as const, data: Buffer.from(png.data).toString("base64"), mimeType: "image/png" },
          { type: "text" as const, text: `pong ${text}` },
        ],
        structuredContent: { echoed: text, pngBytes: png.data.byteLength },
      };
    }
  );
  return server;
}
```

`packages/mcp/src/mcp.ts` (TEMPORARY: replaced in Task 9):

```ts
#!/usr/bin/env node
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createServer } from "./server";

serveStdio(() => createServer());
console.error("gcc-canvas-mcp gate server ready on stdio");
```

- [ ] **Step 3: Install.**

```bash
pnpm install < /dev/null
pnpm --filter @gcc/mcp add @modelcontextprotocol/server zod @napi-rs/canvas < /dev/null
pnpm --filter @gcc/mcp add -D @modelcontextprotocol/client < /dev/null
```

Record the resolved versions (`pnpm --filter @gcc/mcp ls @modelcontextprotocol/server @modelcontextprotocol/client zod @napi-rs/canvas < /dev/null`). Expected: server and client 2.x, zod 4.x (the same 4.6.x as core: `pnpm why zod < /dev/null` should show one zod version, or at least one 4.x). If pnpm reports ignored build scripts for a new dependency, do not approve anything unless the gate in Step 5 fails to run; if it does, use the allow-list that `pnpm help approve-builds` describes and write an "As built" note. Add the root script in `package.json` next to `gcc`: `"gcc-mcp": "node packages/mcp/dist/mcp.js"`.

- [ ] **Step 4: Write the gate tests** `packages/mcp/src/mcp.spawn.test.ts`:

```ts
import { readFileSync } from "node:fs";
import { readPngHeader } from "@gcc/node";
import { afterEach, describe, expect, it } from "vitest";
import { type Connected, connect, MCP_PATH } from "./testing/helpers";

let running: Connected | undefined;
afterEach(async () => {
  await running?.close();
  running = undefined;
});

describe("the built bundle (SDK gate)", () => {
  it("is one ESM file with a node shebang that imports the SDK and the native canvas at run time", () => {
    const source = readFileSync(MCP_PATH, "utf8");
    expect(source.startsWith("#!/usr/bin/env node\n")).toBe(true);
    expect(source.lastIndexOf("#!")).toBe(0);
    expect(source).toContain("@modelcontextprotocol/server/stdio");
    expect(source).not.toContain("node_modules/@modelcontextprotocol"); // the SDK is not bundled
  });

  it("lists a tool whose schema descriptions survive the bundle", async () => {
    running = await connect();
    const { tools } = await running.client.listTools();
    const ping = tools.find((t) => t.name === "ping");
    expect(ping).toBeDefined();
    const props = (ping!.inputSchema as { properties: Record<string, { description?: string }> }).properties;
    expect(props.text.description).toBe("Text to echo");
  });

  it("calls a tool: image block, text block, structured content, and the native canvas works from the bundle", async () => {
    running = await connect();
    const result = await running.client.callTool({ name: "ping", arguments: { text: "hi" } });
    expect(result.isError).toBeFalsy();
    const content = result.content as Array<{ type: string; data?: string; mimeType?: string; text?: string }>;
    expect(content[0]).toMatchObject({ type: "image", mimeType: "image/png" });
    const png = Buffer.from(content[0].data!, "base64");
    expect(readPngHeader(png)).toMatchObject({ width: 32 });
    expect(content[1]).toEqual({ type: "text", text: "pong hi" });
    expect(result.structuredContent).toEqual({ echoed: "hi", pngBytes: png.byteLength });
  });

  it("answers a bad argument with an isError result, not a protocol error", async () => {
    running = await connect();
    const result = await running.client.callTool({ name: "ping", arguments: { text: 5 } });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain("text");
  });

  it("writes its start-up line to stderr", async () => {
    running = await connect();
    await running.client.listTools();
    expect(running.stderr()).toContain("ready on stdio");
  });
});
```

- [ ] **Step 5: Run it.** `pnpm --filter @gcc/mcp test < /dev/null`. Expected: the global setup builds `dist/mcp.js` and all 5 pass. Likely failures and what they mean:
  - Build error resolving `@modelcontextprotocol/server/stdio`: the `rollupOptions.external` pattern was not honoured with `ssr.noExternal: true`. Try `ssr: { noExternal: true, external: ["@napi-rs/canvas", "@modelcontextprotocol/server", "@modelcontextprotocol/server/stdio"] }`. If that still fails, bundle the SDK too (delete both `external` entries for it, remove the "not bundled" assertion, and change the first test to only assert the shebang and the single file) and write an "As built" note with the bundle size.
  - `connect()` fails because `getDefaultEnvironment` is not exported: build the env yourself (`{ PATH: process.env.PATH ?? "", SystemRoot: process.env.SystemRoot ?? "" }` on Windows) and note it.
  - `listTools` shape differs (no `description` on properties): check that the SDK client's zod copy and ours agree on `~standard` JSON schema output; the zod version must be 4.2 or later (Step 3).
  - `structuredContent` rejected by the SDK's output validation: print the error from the result text; fix the gate tool, not the test.
  Also run `pnpm --filter @gcc/mcp typecheck < /dev/null` (expected clean; if `registerTool`'s typed output complains about the returned `content` literal types, keep the `as const` shown) and `pnpm --filter @gcc/mcp build < /dev/null` (record the size of `dist/mcp.js`).

- [ ] **Step 6: Whole-repo run.** `pnpm test < /dev/null` and `pnpm typecheck < /dev/null`. Expected: core 325, node 64, web 377, cli 76 unchanged, mcp 5.

- [ ] **Step 7: Commit**

```bash
git status --short
git add packages/mcp pnpm-lock.yaml package.json
git commit -m "feat(mcp): add the @gcc/mcp package with an MCP SDK gate test"
```

(with the trailer). Add an "As built" note here: installed versions of `@modelcontextprotocol/server`, `@modelcontextprotocol/client`, `zod`; whether the SDK stayed external; anything that differed from this plan's API assumptions (list them: `instructions`, `getDefaultEnvironment`, `callTool` shape).

**As built (Task 1).** Everything in the plan's Task 1 code worked unchanged; no plan code was corrected. Installed: `@modelcontextprotocol/server` 2.4.0, `@modelcontextprotocol/client` 2.4.0 (dev), `zod` 4.6.7 (same as core and node), `@napi-rs/canvas` 1.2.1; no build-script approvals were needed. Unconfirmed items, now confirmed: (1) `instructions` is a field of `ServerOptions`, and `McpServerOptions = ServerOptions & {...}` is the second constructor argument (`new McpServer(info, { instructions })`), checked in the `.d.mts` only (the gate server does not set it yet; Task 9 will exercise it); (2) `getDefaultEnvironment` is a public export of `@modelcontextprotocol/client/stdio` and `connect()` works with it; (3) `client.callTool` returns `content`, `structuredContent`, `isError` as assumed and `listTools()` returns `tools[].inputSchema.properties.<field>.description` (the zod `.describe()` text survives the bundle); (4) `z.looseObject` exists in zod 4.6.7. The SDK stayed external with the plan's `rollupOptions.external: [/^@modelcontextprotocol\//]` (no change to `ssr.external` needed); `dist/mcp.js` is 1,898,189 bytes (mathjs, zod, core and node are bundled), shebang on line 1 only. A bad argument came back as an ordinary `isError` result, as documented. Mutation check: changing the `.describe()` text in `server.ts` made "lists a tool whose schema descriptions survive the bundle" fail; restored. Note `git checkout` cannot restore an untracked file, so mutation checks before the first commit need a manual revert. Counts after the task: mcp 5.

---

### Task 2: Limits, config and the stderr logger

**Files:**
- Create: `packages/mcp/src/limits.ts`, `src/log.ts`, `src/config.ts`, `src/config.test.ts`

- [ ] **Step 1: Write the constants** `packages/mcp/src/limits.ts` (no test of its own; every later test imports it, so the numbers are asserted where they bite):

```ts
/**
 * Limits that suit a chat tool. The image travels inside one JSON-RPC message as base64, and a person is waiting,
 * so everything here is lower than the CLI's. Measured and confirmed in the real-run task (Task 11).
 */

/** Width when the caller gives none. */
export const MCP_DEFAULT_WIDTH = 800;
/** Hosts downscale images shown to the model to about 1.5k px, so more pixels only cost bytes. */
export const MCP_MAX_WIDTH = 1600;
/** Width x height. A tall grid is bounded by this, not by the width. */
export const MCP_MAX_PIXELS = 2_560_000;
/** The encoded PNG (before base64). */
export const MCP_MAX_PNG_BYTES = 2_000_000;
/** Cells x layers for a PNG render. The CLI default is 2,500,000. */
export const MCP_MAX_CELL_LAYERS = 250_000;
/** Cells x layers when the SVG is also requested (SVG needs about 20 times its size in memory). */
export const MCP_MAX_SVG_CELL_LAYERS = 10_000;
/** The SVG text that may be returned to the chat. */
export const MCP_MAX_SVG_CHARS = 1_000_000;
/** Preset text accepted from an agent, and the largest file `save_preset` writes. */
export const MCP_MAX_PRESET_CHARS = 1_000_000;
/** The folder-safe file name stem is cut to this many characters (see safeName.ts). */
export const MAX_FILE_NAME_CHARS = 60;
```

`packages/mcp/src/log.ts`:

```ts
/** The only way this package writes diagnostics: to stderr. Standard output belongs to the MCP protocol. */
export function log(message: string): void {
  process.stderr.write(`${message}\n`);
}
```

- [ ] **Step 2: Write the failing test** `packages/mcp/src/config.test.ts`:

```ts
import { isAbsolute, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseConfig, USAGE } from "./config";

const abs = resolve("some", "presets"); // absolute on every platform

describe("parseConfig", () => {
  it("runs with saving off when nothing is configured", () => {
    expect(parseConfig([], {})).toEqual({ kind: "run", config: { presetDir: undefined } });
  });

  it("takes the folder from --preset-dir", () => {
    expect(parseConfig(["--preset-dir", abs], {})).toEqual({ kind: "run", config: { presetDir: abs } });
    expect(parseConfig([`--preset-dir=${abs}`], {})).toEqual({ kind: "run", config: { presetDir: abs } });
  });

  it("takes the folder from GCC_PRESET_DIR", () => {
    expect(parseConfig([], { GCC_PRESET_DIR: abs })).toEqual({ kind: "run", config: { presetDir: abs } });
  });

  it("lets the argument win over the environment", () => {
    const other = resolve("other");
    expect(parseConfig(["--preset-dir", abs], { GCC_PRESET_DIR: other })).toEqual({ kind: "run", config: { presetDir: abs } });
  });

  it("treats an empty value as not set", () => {
    expect(parseConfig([], { GCC_PRESET_DIR: "  " })).toEqual({ kind: "run", config: { presetDir: undefined } });
    expect(parseConfig(["--preset-dir="], { GCC_PRESET_DIR: abs })).toEqual({ kind: "run", config: { presetDir: undefined } });
  });

  it("rejects a relative folder, naming where it came from", () => {
    const a = parseConfig(["--preset-dir", "presets"], {});
    expect(a).toMatchObject({ kind: "error" });
    expect((a as { message: string }).message).toContain("--preset-dir");
    expect((a as { message: string }).message).toContain("absolute");
    const e = parseConfig([], { GCC_PRESET_DIR: "presets" });
    expect((e as { message: string }).message).toContain("GCC_PRESET_DIR");
  });

  it("normalises the folder (no trailing separator, no ..)", () => {
    const dirty = `${abs}${resolve("/").slice(-1)}..${resolve("/").slice(-1)}presets`;
    const parsed = parseConfig(["--preset-dir", dirty], {});
    expect(parsed.kind).toBe("run");
    if (parsed.kind === "run") {
      expect(isAbsolute(parsed.config.presetDir!)).toBe(true);
      expect(parsed.config.presetDir).not.toContain("..");
    }
  });

  it("handles --help, --version and unknown options", () => {
    expect(parseConfig(["--help"], {})).toEqual({ kind: "help" });
    expect(parseConfig(["-h"], {})).toEqual({ kind: "help" });
    expect(parseConfig(["--version"], {})).toEqual({ kind: "version" });
    expect(parseConfig(["-V"], {})).toEqual({ kind: "version" });
    expect(parseConfig(["--bogus"], {})).toMatchObject({ kind: "error" });
    expect(parseConfig(["stray"], {})).toMatchObject({ kind: "error" });
    expect(parseConfig(["--preset-dir"], {})).toMatchObject({ kind: "error" });
  });

  it("documents the options in the usage text", () => {
    expect(USAGE).toContain("--preset-dir");
    expect(USAGE).toContain("GCC_PRESET_DIR");
    expect(USAGE).toContain("stdio");
  });
});
```

- [ ] **Step 3: Run it to see it fail** (`Cannot find module './config'`): `pnpm --filter @gcc/mcp exec vitest run src/config.test.ts < /dev/null`.

- [ ] **Step 4: Implement** `packages/mcp/src/config.ts`:

```ts
import { isAbsolute, resolve } from "node:path";
import { parseArgs } from "node:util";

export interface Config {
  /** Absolute folder `save_preset` writes into; undefined means saving is switched off. */
  presetDir: string | undefined;
}

export type ParsedConfig =
  | { kind: "run"; config: Config }
  | { kind: "help" }
  | { kind: "version" }
  | { kind: "error"; message: string };

export const USAGE = `gcc-canvas-mcp: an MCP server (stdio) for Generative Cell Canvas.

Usage: gcc-canvas-mcp [--preset-dir DIR]

Options:
  --preset-dir DIR   Folder (absolute path) that save_preset may write .gcc.json files into.
                     Also read from the GCC_PRESET_DIR environment variable; the option wins.
                     Without either, save_preset refuses to save.
  -h, --help         Show this text and exit.
  -V, --version      Show the version and exit.

The server speaks the Model Context Protocol on standard input and output and logs to standard error.
It is started by an MCP host (for example: claude mcp add gcc-canvas -- node <path>/dist/mcp.js).
`;

/** Read the command line and environment. Never throws; a bad setting is `{ kind: "error" }`. */
export function parseConfig(argv: string[], env: Record<string, string | undefined>): ParsedConfig {
  let values: { "preset-dir"?: string; help?: boolean; version?: boolean };
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        "preset-dir": { type: "string" },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "V" },
      },
      allowPositionals: false,
      strict: true,
    }));
  } catch (err) {
    return { kind: "error", message: `${err instanceof Error ? err.message : String(err)} (try --help)` };
  }
  if (values.help) return { kind: "help" };
  if (values.version) return { kind: "version" };

  const fromArg = values["preset-dir"];
  const source = fromArg !== undefined ? "--preset-dir" : "GCC_PRESET_DIR";
  const raw = (fromArg !== undefined ? fromArg : env.GCC_PRESET_DIR)?.trim();
  if (!raw) return { kind: "run", config: { presetDir: undefined } };
  if (!isAbsolute(raw)) {
    return { kind: "error", message: `${source} must be an absolute path (got '${raw}'); a relative path would depend on the host's working directory` };
  }
  return { kind: "run", config: { presetDir: resolve(raw) } };
}
```

- [ ] **Step 5: Run.** Expected: all `config.test.ts` tests pass. `pnpm --filter @gcc/mcp typecheck < /dev/null` clean.

- [ ] **Step 6: Commit** (`git add packages/mcp`): `feat(mcp): limits, config parsing and stderr logger`.

**As built (Task 2).** Implemented exactly as written. The test failed first with `Cannot find module './config'`; then 9 config tests passed (mcp total 14).

---

### Task 3: Results, error mapping and preset sources

**Files:**
- Create: `packages/mcp/src/results.ts`, `results.test.ts`, `src/source.ts`, `source.test.ts`

- [ ] **Step 1: Write the failing tests.**

`packages/mcp/src/results.test.ts`:

```ts
import { failure } from "@gcc/node";
import { describe, expect, it } from "vitest";
import { errorResult, failureResult, textResult } from "./results";

describe("textResult", () => {
  it("has a text block and the structured content, and is not an error", () => {
    const r = textResult("hello", { a: 1 });
    expect(r.content).toEqual([{ type: "text", text: "hello" }]);
    expect(r.structuredContent).toEqual({ a: 1 });
    expect(r.isError).toBeUndefined();
  });
});

describe("errorResult", () => {
  it("is a text block marked isError, with no structured content", () => {
    expect(errorResult("nope")).toEqual({ content: [{ type: "text", text: "nope" }], isError: true });
  });
});

describe("failureResult", () => {
  it("names the kind and keeps the library's sentence", () => {
    const r = failureResult(failure("limit", "Too much work: 9 cells"));
    expect(r.isError).toBe(true);
    expect(r.content).toHaveLength(1);
    expect((r.content[0] as { text: string }).text).toBe("Over a limit: Too much work: 9 cells");
  });

  it("lists several problems as bullets with a count", () => {
    const r = failureResult(failure("invalid", "grid.cols: must be at least 1", "seed: must be a number"));
    expect((r.content[0] as { text: string }).text).toBe("Invalid input (2 problems):\n- grid.cols: must be at least 1\n- seed: must be a number");
  });

  it("adds a recovery hint for formula errors", () => {
    const text = (failureResult(failure("evaluate", "layer 1, size: Unknown variable 'zzz' (chars 0-3)")).content[0] as { text: string }).text;
    expect(text).toContain("A formula could not be evaluated: layer 1, size: Unknown variable 'zzz' (chars 0-3)");
    expect(text).toContain("get_formula_reference");
  });

  it("uses a caller's hint when given", () => {
    const text = (failureResult(failure("invalid", "x"), "Try y.").content[0] as { text: string }).text;
    expect(text).toBe("Invalid input: x\nTry y.");
  });

  it("has a heading for every failure kind", () => {
    for (const kind of ["invalid", "io", "limit", "evaluate", "encode"] as const) {
      const text = (failureResult(failure(kind, "m")).content[0] as { text: string }).text;
      expect(text).toMatch(/^[A-Z][^:]+: m/);
    }
  });
});
```

`packages/mcp/src/source.test.ts`:

```ts
import { serializePreset } from "@gcc/core";
import { makePreset } from "@gcc/node/testing";
import { describe, expect, it } from "vitest";
import { MCP_MAX_PRESET_CHARS } from "./limits";
import { pickSource, resolvePresetSource } from "./source";

describe("pickSource", () => {
  it("needs exactly one of preset and shipped", () => {
    expect(pickSource({})).toMatchObject({ ok: false, kind: "invalid" });
    expect((pickSource({}) as { errors: string[] }).errors[0]).toContain("'preset'");
    expect((pickSource({}) as { errors: string[] }).errors[0]).toContain("'shipped'");
    expect(pickSource({ preset: "{}", shipped: "noise-field" })).toMatchObject({ ok: false, errors: [expect.stringContaining("not both")] });
  });

  it("finds a shipped preset by slug or full name, and lists the slugs when unknown", () => {
    const bySlug = pickSource({ shipped: "honeycomb-flat" });
    expect(bySlug).toMatchObject({ ok: true, via: "shipped" });
    expect(pickSource({ shipped: "Honeycomb (flat-top hex grid)" })).toMatchObject({ ok: true, via: "shipped" });
    const unknown = pickSource({ shipped: "nope" });
    expect(unknown).toMatchObject({ ok: false, kind: "invalid" });
    expect((unknown as { errors: string[] }).errors[0]).toContain("'nope'");
    expect((unknown as { errors: string[] }).errors[0]).toContain("noise-field");
  });

  it("accepts the preset as JSON text or as an object", () => {
    const preset = makePreset();
    const asText = pickSource({ preset: serializePreset(preset) });
    const asObject = pickSource({ preset: JSON.parse(serializePreset(preset)) as Record<string, unknown> });
    expect(asText).toMatchObject({ ok: true, via: "inline" });
    expect(asObject).toMatchObject({ ok: true, via: "inline" });
    expect((asObject as { text: string }).text).toBe(JSON.stringify(JSON.parse(serializePreset(preset))));
  });

  it("refuses preset text over the limit as a limit failure", () => {
    const big = pickSource({ preset: " ".repeat(MCP_MAX_PRESET_CHARS + 1) });
    expect(big).toMatchObject({ ok: false, kind: "limit" });
    expect((big as { errors: string[] }).errors[0]).toContain("1,000,000");
  });
});

describe("resolvePresetSource", () => {
  it("returns the parsed preset for inline JSON and for a shipped name", () => {
    const preset = makePreset({ name: "Mine" });
    const inline = resolvePresetSource({ preset: JSON.parse(serializePreset(preset)) as Record<string, unknown> });
    expect(inline).toMatchObject({ ok: true, via: "inline", preset: { name: "Mine" } });
    const shipped = resolvePresetSource({ shipped: "noise-field" });
    expect(shipped).toMatchObject({ ok: true, via: "shipped", preset: { name: "Noise field (with sliders)" } });
  });

  it("reports schema problems with their field paths", () => {
    const r = resolvePresetSource({ preset: { version: 1, grid: { kind: "square", cols: 0, rows: 1 } } });
    expect(r).toMatchObject({ ok: false, kind: "invalid" });
    expect((r as { errors: string[] }).errors.join("\n")).toContain("grid.cols");
  });

  it("reports text that is not JSON", () => {
    expect(resolvePresetSource({ preset: "this is not json" })).toMatchObject({ ok: false, errors: [expect.stringContaining("not valid JSON")] });
  });
});
```

- [ ] **Step 2: Run to see them fail** (modules missing).

- [ ] **Step 3: Implement** `packages/mcp/src/results.ts`:

```ts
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
```

`packages/mcp/src/source.ts`:

```ts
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
```

- [ ] **Step 4: Run.** Expected: pass. Typecheck clean. If `z.record(z.string(), z.unknown())` is rejected by the types (zod 4 needs two arguments, which this is), keep it; if `.optional().describe()` order matters for the JSON schema, the Task 10 test on `tools/list` descriptions decides.

- [ ] **Step 5: Commit** (`git add packages/mcp`): `feat(mcp): result helpers, failure mapping and the shared preset source`.

**As built (Task 3).** Implemented exactly as written. Tests failed first (modules missing), then all passed (results 7, source 7); typecheck clean; no plan code was corrected.

---

### Task 4: Safe file names

**Files:**
- Create: `packages/mcp/src/safeName.ts`, `safeName.test.ts`

Reimplements `safeFileName` from `packages/web/src/files.ts` (same rules, same reserved-name handling) because that file also holds DOM code. Recorded as deliberate duplication; moving it into `@gcc/node` is a follow-up.

- [ ] **Step 1: Write the failing test** `packages/mcp/src/safeName.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { safePresetFileName } from "./safeName";

describe("safePresetFileName", () => {
  it("turns a name into a .gcc.json file name", () => {
    expect(safePresetFileName("My preset")).toBe("My-preset.gcc.json");
    expect(safePresetFileName("Hexagon rings (square grid)")).toBe("Hexagon-rings-square-grid.gcc.json");
  });

  it("strips an extension the caller typed", () => {
    expect(safePresetFileName("dots.json")).toBe("dots.gcc.json");
    expect(safePresetFileName("dots.gcc.json")).toBe("dots.gcc.json");
    expect(safePresetFileName("DOTS.JSON")).toBe("DOTS.gcc.json");
  });

  it("never lets a path through", () => {
    for (const hostile of ["../../evil", "..\\..\\evil", "a/b", "a\\b", "C:\\Windows\\x", "/etc/passwd", "..", ".", "...", "a/../../b", "\\\\server\\share\\x"]) {
      const name = safePresetFileName(hostile);
      expect(name, hostile).toMatch(/^[A-Za-z0-9._-]+\.gcc\.json$/);
      expect(name, hostile).not.toMatch(/[\\/:]/);
      expect(name.startsWith("."), hostile).toBe(false);
      expect(name.slice(0, -".gcc.json".length), hostile).not.toMatch(/^\.+$/);
    }
    expect(safePresetFileName("../../evil")).toBe("evil.gcc.json");
  });

  it("falls back when nothing usable is left", () => {
    expect(safePresetFileName("")).toBe("preset.gcc.json");
    expect(safePresetFileName(undefined)).toBe("preset.gcc.json");
    expect(safePresetFileName("日本語")).toBe("preset.gcc.json");
    expect(safePresetFileName("///")).toBe("preset.gcc.json");
    expect(safePresetFileName(".json")).toBe("preset.gcc.json");
  });

  it("reduces accented letters", () => {
    expect(safePresetFileName("café")).toBe("cafe.gcc.json");
  });

  it("prefixes Windows device names, also with an extension part", () => {
    for (const n of ["con", "NUL", "com1", "LPT9", "aux", "prn", "nul.txt", "COM1.v2"]) {
      expect(safePresetFileName(n), n).toMatch(/^preset-/);
    }
    expect(safePresetFileName("console")).toBe("console.gcc.json");
  });

  it("cuts long names and does not leave a trailing dot or dash", () => {
    const name = safePresetFileName("x".repeat(200));
    expect(name).toBe(`${"x".repeat(60)}.gcc.json`);
    expect(safePresetFileName(`${"y".repeat(59)}-tail`)).toBe(`${"y".repeat(59)}.gcc.json`);
  });
});
```

- [ ] **Step 2: Run to see it fail.** Then implement `packages/mcp/src/safeName.ts`:

```ts
import { MAX_FILE_NAME_CHARS } from "./limits";

const EXTENSION = ".gcc.json";

/**
 * `<name>.gcc.json` with anything unsafe for a file name replaced by "-". The result contains only letters,
 * digits, ".", "_" and "-", never starts with a dot, and never contains a path separator, so joining it to a
 * folder cannot leave the folder. `fallback` is used when nothing usable is left, and as a prefix for the names
 * Windows reserves. A trailing `.json` or `.gcc.json` typed by the caller is removed first. Mirrors
 * `safeFileName` in the web package (same rules and cases).
 */
export function safePresetFileName(name: string | undefined, fallback = "preset"): string {
  const base = (name ?? "")
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .trim()
    .replace(/(\.gcc)?\.json$/i, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, MAX_FILE_NAME_CHARS)
    .replace(/[-.]+$/g, "");
  // Windows treats a name as the device when the part before the FIRST dot is reserved: CON, NUL.x, COM1.v2.
  const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(base);
  return `${base === "" ? fallback : reserved ? `${fallback}-${base}` : base}${EXTENSION}`;
}
```

- [ ] **Step 3: Run.** Expected: pass. Check the `"a/../../b"` case by hand if it fails: `/` and `..` become `a-..-..-b`, which is allowed by the regex (dots inside a name are harmless: there is no separator). The test only requires no separator and no leading dot, so it should pass; if `expect(...).toMatch` complains about the second loop assertion for a name that is only dots, the fallback applies, which is what the test wants.

- [ ] **Step 4: Commit** (`git add packages/mcp`): `feat(mcp): safe preset file names`.

**As built (Task 4).** Implemented exactly as written; the 7 tests failed first (missing module), then passed. Mutation check: allowing `/` and `\` through the character-class replacement made "never lets a path through" and "falls back when nothing usable is left" fail; restored, 7 pass.

---

### Task 5: The formula guide, `validate_preset`, `list_shipped_presets`, `get_formula_reference` handlers

**Files:**
- Create: `packages/mcp/src/guide.ts`, `guide.test.ts`, `src/tools/validate.ts`, `validate.test.ts`, `list.ts`, `list.test.ts`, `reference.ts`, `reference.test.ts`

- [ ] **Step 1: Write the failing tests.**

`packages/mcp/src/guide.test.ts`:

```ts
import { describeFunctions, describeVariables, parsePresetText, validatePresetText } from "@gcc/node";
import { describe, expect, it } from "vitest";
import { buildFormulaGuide, PRESET_SKELETON } from "./guide";

describe("PRESET_SKELETON", () => {
  it("is a valid preset (schema and formulas), so the example in the tool descriptions cannot rot", () => {
    expect(parsePresetText(PRESET_SKELETON).ok).toBe(true);
    expect(validatePresetText(PRESET_SKELETON).ok).toBe(true);
  });
});

describe("buildFormulaGuide", () => {
  const guide = buildFormulaGuide();

  it("names every function and variable the library knows", () => {
    for (const f of describeFunctions()) expect(guide, f.name).toContain(f.name);
    for (const v of describeVariables()) expect(guide, v.name).toContain(v.name);
  });

  it("says there are no comparison or logical operators, and what to use instead", () => {
    expect(guide).toMatch(/no comparison/i);
    expect(guide).toContain("smoothstep");
    expect(guide).toContain("mask");
    expect(guide).toContain("0.5");
  });

  it("is short enough to sit in a tool description", () => {
    expect(guide.length).toBeLessThan(3500);
  });
});
```

`packages/mcp/src/tools/validate.test.ts`:

```ts
import { serializePreset } from "@gcc/core";
import { makePreset } from "@gcc/node/testing";
import { describe, expect, it } from "vitest";
import { MCP_MAX_CELL_LAYERS } from "../limits";
import { handleValidate } from "./validate";

const text = (r: { content: Array<{ type: string; text?: string }> }) => r.content.map((c) => c.text ?? "").join("\n");

describe("handleValidate", () => {
  it("reports a valid preset with a summary", () => {
    const r = handleValidate({ preset: JSON.parse(serializePreset(makePreset({ name: "Dots", grid: { kind: "hex-flat", cols: 4, rows: 3 } }))) as Record<string, unknown> });
    expect(r.isError).toBeUndefined();
    expect(r.structuredContent).toMatchObject({ valid: true, name: "Dots", grid: { kind: "hex-flat", cols: 4, rows: 3 }, layers: 1, sliders: 0, errors: [], warnings: [] });
    expect(text(r)).toContain('Valid preset "Dots"');
    expect(text(r)).toContain("hex-flat");
  });

  it("validates a shipped preset by name", () => {
    expect(handleValidate({ shipped: "honeycomb-pointy" }).structuredContent).toMatchObject({ valid: true });
  });

  it("reports schema problems as data (valid: false, not isError) with their field paths", () => {
    const r = handleValidate({ preset: { version: 1, grid: { kind: "square", cols: 0, rows: 1 } } });
    expect(r.isError).toBeUndefined();
    const s = r.structuredContent as { valid: boolean; errors: string[] };
    expect(s.valid).toBe(false);
    expect(s.errors.join("\n")).toContain("grid.cols");
    expect(text(r)).toContain("Invalid preset");
    expect(text(r)).toContain("grid.cols");
  });

  it("finds formula errors the schema cannot see (syntax, unknown names, q on a square grid)", () => {
    const bad = (formula: string) =>
      handleValidate({ preset: JSON.parse(serializePreset(makePreset({ layers: [{ shape: "circle", formulas: { size: formula } }] }))) as Record<string, unknown> });
    expect((bad("nope(").structuredContent as { errors: string[] }).errors[0]).toContain("layer 1, size");
    expect((bad("zzz + 1").structuredContent as { errors: string[] }).errors[0]).toContain("Unknown variable 'zzz'");
    expect((bad("q").structuredContent as { errors: string[] }).errors[0]).toContain("Unknown variable 'q'");
    expect(text(bad("zzz"))).toContain("get_formula_reference");
  });

  it("warns when render_preset would refuse the size, but the preset is still valid", () => {
    const rows = Math.ceil(MCP_MAX_CELL_LAYERS / 100) + 1;
    const r = handleValidate({ preset: JSON.parse(serializePreset(makePreset({ grid: { kind: "square", cols: 100, rows } }))) as Record<string, unknown> });
    const s = r.structuredContent as { valid: boolean; warnings: string[] };
    expect(s.valid).toBe(true);
    expect(s.warnings[0]).toContain("render_preset");
    expect(s.warnings[0]).toContain("250,000");
  });

  it("treats a request problem as an error: neither or both inputs, an unknown shipped name", () => {
    expect(handleValidate({}).isError).toBe(true);
    expect(handleValidate({ shipped: "nope" }).isError).toBe(true);
    expect(handleValidate({ shipped: "noise-field", preset: "{}" }).isError).toBe(true);
  });

  it("reports text that is not JSON as invalid data", () => {
    const r = handleValidate({ preset: "{nope" });
    expect(r.isError).toBeUndefined();
    expect((r.structuredContent as { errors: string[] }).errors[0]).toContain("not valid JSON");
  });
});
```

`packages/mcp/src/tools/list.test.ts`:

```ts
import { listShippedPresets, parsePresetText } from "@gcc/node";
import { describe, expect, it } from "vitest";
import { handleListShipped } from "./list";

describe("handleListShipped", () => {
  it("lists every shipped preset with slug, name, grid, layers and sliders, and no JSON by default", () => {
    const r = handleListShipped({});
    const s = r.structuredContent as { presets: Array<Record<string, unknown>> };
    expect(s.presets.map((p) => p.slug)).toEqual(listShippedPresets().map((p) => p.slug));
    expect(s.presets[0]).toMatchObject({ slug: "hexagon-rings", name: "Hexagon rings (square grid)", layers: expect.any(Number), sliders: expect.any(Number) });
    expect(s.presets[0]).not.toHaveProperty("json");
    expect(r.isError).toBeUndefined();
    const text = (r.content[0] as { text: string }).text;
    for (const p of listShippedPresets()) expect(text).toContain(p.slug);
  });

  it("includes complete, valid preset JSON on request", () => {
    const r = handleListShipped({ include_json: true });
    const s = r.structuredContent as { presets: Array<{ slug: string; json: string }> };
    expect(s.presets).toHaveLength(listShippedPresets().length);
    for (const p of s.presets) {
      expect(parsePresetText(p.json).ok, p.slug).toBe(true);
    }
    expect((r.content[0] as { text: string }).text).toContain('"version"');
  });
});
```

`packages/mcp/src/tools/reference.test.ts`:

```ts
import { formulaReference } from "@gcc/node";
import { describe, expect, it } from "vitest";
import { handleReference } from "./reference";

const text = (r: { content: Array<{ text?: string }> }) => r.content.map((c) => c.text ?? "").join("\n");

describe("handleReference", () => {
  const ref = formulaReference();

  it("returns every topic by default, in text and structured form", () => {
    const r = handleReference({});
    const s = r.structuredContent as Record<string, Array<{ name: string }>>;
    expect(Object.keys(s).sort()).toEqual(["constants", "functions", "properties", "shapes", "variables"]);
    expect(s.functions.map((f) => f.name)).toEqual(ref.functions.map((f) => f.name));
    for (const f of ref.functions) expect(text(r)).toContain(f.name);
    for (const p of ref.properties) expect(text(r)).toContain(p.name);
    for (const sh of ref.shapes) expect(text(r)).toContain(sh.name);
    for (const v of ref.variables) expect(text(r)).toContain(v.name);
    for (const c of ref.constants) expect(text(r)).toContain(c.name);
  });

  it("returns one topic only", () => {
    const r = handleReference({ topic: "shapes" });
    expect(Object.keys(r.structuredContent as object)).toEqual(["shapes"]);
    expect(text(r)).toContain("circle");
    expect(text(r)).not.toContain("smoothstep");
  });

  it("marks hex-only variables", () => {
    expect(text(handleReference({ topic: "variables" }))).toMatch(/\bq\b.*hex/i);
  });

  it("repeats the no-comparison-operators rule in the full reference", () => {
    expect(text(handleReference({}))).toMatch(/no comparison/i);
  });

  it("rejects an unknown topic as an error result (the handler is also called without schema validation)", () => {
    expect(handleReference({ topic: "nope" as never }).isError).toBe(true);
  });
});
```

- [ ] **Step 2: Run to see them fail** (modules missing).

- [ ] **Step 3: Implement.**

`packages/mcp/src/guide.ts`:

```ts
import { describeConstants, describeFunctions, describeProperties, describeVariables } from "@gcc/node";

/** A small valid preset for tool descriptions. A test parses and validates it. */
export const PRESET_SKELETON = JSON.stringify({
  version: 1,
  name: "Dots",
  grid: { kind: "square", cols: 12, rows: 12 },
  seed: 1,
  background: { hue: 220, saturation: 0.4, lightness: 0.1 },
  layers: [{ shape: "circle", formulas: { size: "0.4 + 0.5 * noise(u * 4, v * 4)", fillHue: "x * 20" } }],
  sliders: [],
});

/**
 * The formula language in a few lines, built from the library's own tables so it cannot drift. Used inside tool
 * descriptions, so it stays short: full text per entry is in get_formula_reference.
 */
export function buildFormulaGuide(): string {
  const variables = describeVariables()
    .map((v) => `${v.name}${v.hexOnly ? " (hex grids only)" : ""}`)
    .join(", ");
  const functions = describeFunctions().map((f) => f.signature).join(", ");
  const constants = describeConstants().map((c) => c.name).join(", ");
  const properties = describeProperties().map((p) => p.name).join(", ");
  return [
    "Formulas are math expressions evaluated once per cell, in a layer's 'formulas' object (property name to expression).",
    `Variables: ${variables}, and the names of the preset's sliders. Constants: ${constants}.`,
    `Functions: ${functions}. Arithmetic with + - * / and parentheses works.`,
    "There are NO comparison or logical operators (no <, >, ==, &&, ||, ?:) and no other functions: anything not listed is rejected. Build conditions from min, max, clamp, smoothstep, floor, mod and abs.",
    "A layer's 'mask' property shows the shape where its value is above 0.5; empty properties use their defaults.",
    `Properties: ${properties}. get_formula_reference gives the meaning, range and default of each.`,
    `Minimal valid preset: ${PRESET_SKELETON}`,
  ].join("\n");
}
```

If the guide exceeds 3500 characters with the real signature and property lists, shorten by listing only names (`f.name`) in place of signatures, then re-run; the limit exists so descriptions stay readable. Record the final length in an "As built" note.

`packages/mcp/src/tools/validate.ts`:

```ts
import { validatePreset, validatePresetText } from "@gcc/node";
import type { Preset } from "@gcc/core";
import { PRESET_HINT, pickSource, type PresetSourceArgs } from "../source";
import { MCP_MAX_CELL_LAYERS } from "../limits";
import { errorResult, failureResult, textResult, type ToolResult } from "../results";

function summary(preset: Preset): string {
  const g = preset.grid;
  const sliders = preset.sliders.length;
  return `${g.kind} grid ${g.cols} x ${g.rows}, ${preset.layers.length} layer${preset.layers.length === 1 ? "" : "s"}, ${sliders} slider${sliders === 1 ? "" : "s"}`;
}

/** Cheap checks of this server's own limits, so validate does not say OK for a preset render_preset will refuse. */
function limitWarnings(preset: Preset): string[] {
  const work = preset.grid.cols * preset.grid.rows * preset.layers.length;
  if (work > MCP_MAX_CELL_LAYERS) {
    return [
      `render_preset will refuse this preset: ${work.toLocaleString("en-US")} cell-layers (cells x layers); the limit here is ${MCP_MAX_CELL_LAYERS.toLocaleString("en-US")}. Use a smaller grid or fewer layers.`,
    ];
  }
  return [];
}

/** validate_preset: the schema check and a formula dry run. An invalid preset is a normal result (valid: false); only an unusable request is an error. */
export function handleValidate(args: PresetSourceArgs): ToolResult {
  try {
    const picked = pickSource(args);
    if (!picked.ok) return failureResult(picked);
    const checked = picked.via === "shipped" ? ((): ReturnType<typeof validatePresetText> => {
      const r = validatePreset(picked.preset);
      return r.ok ? { ok: true, preset: picked.preset } : r;
    })() : validatePresetText(picked.text);

    if (!checked.ok) {
      const lines = checked.errors.map((e) => `- ${e}`).join("\n");
      const hint = checked.kind === "evaluate" ? "Fix the formula and try again. get_formula_reference lists every function, variable and property." : PRESET_HINT;
      return textResult(
        `Invalid preset (${checked.errors.length} problem${checked.errors.length === 1 ? "" : "s"}):\n${lines}\n${hint}`,
        { valid: false, errors: checked.errors, warnings: [] }
      );
    }
    const { preset } = checked;
    const warnings = limitWarnings(preset);
    const name = preset.name ?? null;
    const head = `Valid preset${name ? ` "${name}"` : ""}: ${summary(preset)}.`;
    return textResult(warnings.length ? `${head}\nWarning: ${warnings.join("\nWarning: ")}` : head, {
      valid: true,
      name,
      grid: { kind: preset.grid.kind, cols: preset.grid.cols, rows: preset.grid.rows },
      layers: preset.layers.length,
      sliders: preset.sliders.length,
      errors: [],
      warnings,
    });
  } catch (err) {
    return errorResult(`Internal error: ${err instanceof Error ? err.message : String(err)}`);
  }
}
```

`packages/mcp/src/tools/list.ts`:

```ts
import { listShippedPresets } from "@gcc/node";
import { serializePreset } from "@gcc/core";
import { errorResult, textResult, type ToolResult } from "../results";

export interface ListArgs { include_json?: boolean }

/** list_shipped_presets: slug, name, grid, layer and slider counts; with `include_json` also the complete preset JSON (the best format example there is). */
export function handleListShipped(args: ListArgs): ToolResult {
  try {
    const include = args.include_json === true;
    const infos = listShippedPresets();
    const presets = infos.map((p) => ({
      slug: p.slug,
      name: p.name,
      grid: { kind: p.grid.kind, cols: p.grid.cols, rows: p.grid.rows },
      layers: p.layers,
      sliders: p.sliders,
      ...(include ? { json: serializePreset(p.preset) } : {}),
    }));
    const lines = infos.map(
      (p) => `- ${p.slug}: ${p.name} (${p.grid.kind} grid ${p.grid.cols} x ${p.grid.rows}, ${p.layers} layer${p.layers === 1 ? "" : "s"}, ${p.sliders} slider${p.sliders === 1 ? "" : "s"})`
    );
    let text = `${infos.length} shipped presets. Use a slug or name as 'shipped' in render_preset or validate_preset.\n${lines.join("\n")}`;
    if (include) text += `\n\n${presets.map((p) => `--- ${p.slug} ---\n${(p as { json: string }).json}`).join("\n\n")}`;
    return textResult(text, { presets });
  } catch (err) {
    return errorResult(`Internal error: ${err instanceof Error ? err.message : String(err)}`);
  }
}
```

`packages/mcp/src/tools/reference.ts`:

```ts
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
    const topics = topic === "all" ? (["functions", "variables", "constants", "properties", "shapes"] as const) : ([topic] as const);
    const text = [...topics.map((t) => section(t, ref)), ...(topic === "all" ? [RULES] : [])].join("\n\n");
    const structured: Record<string, unknown> = {};
    for (const t of topics) structured[t] = ref[t];
    return textResult(text, structured);
  } catch (err) {
    return errorResult(`Internal error: ${err instanceof Error ? err.message : String(err)}`);
  }
}
```

(`topic === "all"` narrowing: TypeScript may need `const topics: Array<Exclude<ReferenceTopic,"all">> = ...`; fix types as needed without changing behaviour.)

- [ ] **Step 4: Run.** Expected: pass. If the `'q'` hex-only test regex does not match the variable line, print the line and fix the TEST's regex to the real wording (the product text above is what the plan wants). If a property has `min` only, `range 0 to ` looks odd: change the formatting to print only the bounds that exist, with a test.

- [ ] **Step 5: Commit** (`git add packages/mcp`): `feat(mcp): formula guide and the validate, list and reference handlers`.

**As built (Task 5).** Implemented as written; the 4 test files failed first (modules missing), then 18 tests passed (guide 4, validate 7, list 2, reference 5); the guide stayed under the 3500-character limit with full signatures (no shortening). Two type-only fixes: in `reference.ts` `topics` is annotated `Array<Exclude<ReferenceTopic, "all">>` (as the plan anticipated), and the `text` helper in `reference.test.ts` takes `{ type: string; text?: string }` blocks (as in the other tests) so `ToolResult` is assignable. No behaviour changes.

---

### Task 6: The `render_preset` handler

**Files:**
- Create: `packages/mcp/src/tools/render.ts`, `render.test.ts`

- [ ] **Step 1: Write the failing tests** `packages/mcp/src/tools/render.test.ts`:

```ts
import { exportSize, renderSceneToSvg, serializePreset } from "@gcc/core";
import { createPresetGrid, findShippedPreset, readPngHeader } from "@gcc/node";
import { closeTo, decodePng, evaluateDirect, hslToRgb, makePreset, pixelAt } from "@gcc/node/testing";
import { describe, expect, it } from "vitest";
import { MCP_DEFAULT_WIDTH, MCP_MAX_CELL_LAYERS, MCP_MAX_PIXELS, MCP_MAX_SVG_CELL_LAYERS, MCP_MAX_WIDTH } from "../limits";
import type { ImageBlock, TextBlock } from "../results";
import { handleRender } from "./render";

const asObject = (p: ReturnType<typeof makePreset>) => JSON.parse(serializePreset(p)) as Record<string, unknown>;
const texts = (r: { content: Array<{ type: string; text?: string }> }) => r.content.filter((c) => c.type === "text").map((c) => c.text as string);

describe("handleRender", () => {
  it("returns the PNG as an image block, then a text summary, and structured content", async () => {
    const r = await handleRender({ preset: asObject(makePreset({ name: "Dot" })), width: 64 });
    expect(r.isError).toBeUndefined();
    expect(r.content).toHaveLength(2);
    const image = r.content[0] as ImageBlock;
    expect(image.type).toBe("image");
    expect(image.mimeType).toBe("image/png");
    const bytes = Buffer.from(image.data, "base64");
    expect(readPngHeader(bytes)).toMatchObject({ width: 64, height: 64, bitDepth: 8 });
    const summary = (r.content[1] as TextBlock).text;
    expect(summary).toContain('"Dot"');
    expect(summary).toContain("64 x 64");
    expect(r.structuredContent).toMatchObject({ name: "Dot", width: 64, height: 64, bytes: bytes.byteLength, seed: 1, transparent: false, svgIncluded: false, warnings: [] });
    expect(JSON.stringify(r.structuredContent)).not.toContain(image.data.slice(0, 40)); // no base64 duplicate in structured content
  });

  it("draws what the preset says (background and cell colours)", async () => {
    const r = await handleRender({ preset: asObject(makePreset()), width: 40 });
    const image = await decodePng(Buffer.from((r.content[0] as ImageBlock).data, "base64"));
    const bg = hslToRgb(120, 1, 0.25);
    expect(closeTo(pixelAt(image, 0, 0), [...bg, 255], 3)).toBe(true);
    expect(closeTo(pixelAt(image, 20, 20), [255, 0, 0, 255], 2)).toBe(true);
  });

  it("renders a shipped preset by slug and by name with the same bytes", async () => {
    const a = await handleRender({ shipped: "noise-field", width: 96 });
    const b = await handleRender({ shipped: "Noise field (with sliders)", width: 96 });
    expect((a.content[0] as ImageBlock).data).toBe((b.content[0] as ImageBlock).data);
  });

  it("uses the default width when none is given", async () => {
    const r = await handleRender({ shipped: "hexagon-rings" });
    const { grid } = evaluateDirect(findShippedPreset("hexagon-rings")!.preset);
    expect(readPngHeader(Buffer.from((r.content[0] as ImageBlock).data, "base64")).width).toBe(exportSize(grid, MCP_DEFAULT_WIDTH).width);
  });

  it("honours transparent and seed", async () => {
    const opaque = await handleRender({ shipped: "honeycomb-pointy", width: 120 });
    const clear = await handleRender({ shipped: "honeycomb-pointy", width: 120, transparent: true });
    const corner = async (r: typeof opaque) => pixelAt(await decodePng(Buffer.from((r.content[0] as ImageBlock).data, "base64")), 0, 0);
    expect((await corner(opaque))[3]).toBe(255);
    expect((await corner(clear))[3]).toBe(0);
    expect(clear.structuredContent).toMatchObject({ transparent: true });

    const s1 = await handleRender({ shipped: "noise-field", width: 96, seed: 1 });
    const s2 = await handleRender({ shipped: "noise-field", width: 96, seed: 2 });
    const s1again = await handleRender({ shipped: "noise-field", width: 96, seed: 1 });
    expect((s1.content[0] as ImageBlock).data).not.toBe((s2.content[0] as ImageBlock).data);
    expect((s1.content[0] as ImageBlock).data).toBe((s1again.content[0] as ImageBlock).data);
    expect(s2.structuredContent).toMatchObject({ seed: 2 });
  });

  it("adds the SVG as a third text block, equal to core's writer, only when asked", async () => {
    const preset = makePreset({ name: "Dot" });
    const r = await handleRender({ preset: asObject(preset), width: 64, svg: true });
    expect(r.content).toHaveLength(3);
    const { grid, scene } = evaluateDirect(preset);
    expect((r.content[2] as TextBlock).text).toBe(renderSceneToSvg(grid, scene, { width: 64, transparent: false, title: "Dot" }));
    expect(r.structuredContent).toMatchObject({ svgIncluded: true });
    expect((await handleRender({ preset: asObject(preset), width: 64 })).content).toHaveLength(2);
  });

  it("keeps the PNG and reports a warning when only the SVG is over its limit", async () => {
    const cols = 100;
    const rows = Math.floor(MCP_MAX_SVG_CELL_LAYERS / cols) + 1; // just over the SVG limit, far under the PNG limit
    const r = await handleRender({ preset: asObject(makePreset({ grid: { kind: "square", cols, rows } })), width: 100, svg: true });
    expect(r.isError).toBeUndefined();
    expect(r.content[0].type).toBe("image");
    expect(r.content).toHaveLength(2);
    const s = r.structuredContent as { svgIncluded: boolean; warnings: string[] };
    expect(s.svgIncluded).toBe(false);
    expect(s.warnings.join("\n")).toContain("SVG was not included");
    expect(texts(r).join("\n")).toContain("SVG was not included");
  });

  it("refuses a width over the limit, or not a whole number, as an error result", async () => {
    for (const width of [MCP_MAX_WIDTH + 1, 0, 1.5, -3, Number.NaN]) {
      const r = await handleRender({ shipped: "noise-field", width });
      expect(r.isError, String(width)).toBe(true);
      expect(texts(r)[0]).toContain(String(MCP_MAX_WIDTH));
    }
    expect((await handleRender({ shipped: "noise-field", width: MCP_MAX_WIDTH, seed: 1.5 })).isError).toBe(true);
  });

  it("refuses an image with too many pixels even when the width is allowed (a tall grid)", async () => {
    const preset = makePreset({ grid: { kind: "square", cols: 1, rows: 60 } });
    const size = exportSize(createPresetGrid(preset.grid), MCP_MAX_WIDTH);
    expect(size.width * size.height).toBeGreaterThan(MCP_MAX_PIXELS); // the premise of the test
    const r = await handleRender({ preset: asObject(preset), width: MCP_MAX_WIDTH });
    expect(r.isError).toBe(true);
    expect(texts(r)[0]).toContain("2,560,000");
  });

  it("refuses too much work before rendering, naming the limit", async () => {
    const rows = Math.ceil(MCP_MAX_CELL_LAYERS / 100) + 1;
    const r = await handleRender({ preset: asObject(makePreset({ grid: { kind: "square", cols: 100, rows } })), width: 100 });
    expect(r.isError).toBe(true);
    expect(texts(r)[0]).toContain("Too much work");
    expect(texts(r)[0]).toContain("250,000");
  });

  it("refuses a PNG over the byte limit with advice (noisy preset)", async () => {
    // A 100 x 100 grid of tiny noisy cells at the maximum width is the worst case for PNG size; the limit is checked after encoding.
    const noisy = makePreset({
      grid: { kind: "square", cols: 100, rows: 100 },
      layers: [{ shape: "circle", formulas: { size: "0.9", fillHue: "noise(x * 7.3, y * 5.1) * 360", fillSat: "1", fillLight: "0.3 + 0.4 * noise(y * 3.7, x * 2.9)", rotation: "noise(x, y) * 6" } }],
    });
    const r = await handleRender({ preset: asObject(noisy), width: MCP_MAX_WIDTH });
    if (r.isError) {
      expect(texts(r)[0]).toContain("2,000,000");
      expect(texts(r)[0]).toMatch(/width/);
    } else {
      // Not over the limit on this machine: then the image must be under it. (Task 11 measures the real worst case and, if needed, pins a preset that crosses it.)
      expect(Buffer.from((r.content[0] as ImageBlock).data, "base64").byteLength).toBeLessThanOrEqual(2_000_000);
    }
  });

  it("maps library failures to isError results with the library's sentences", async () => {
    const bad = await handleRender({ preset: { version: 1, grid: { kind: "square", cols: 0, rows: 1 } } });
    expect(bad.isError).toBe(true);
    expect(texts(bad).join("\n")).toContain("grid.cols");
    expect(texts(bad).join("\n")).toContain("list_shipped_presets");

    const formula = await handleRender({ preset: asObject(makePreset({ layers: [{ shape: "circle", formulas: { size: "zzz" } }] })), width: 32 });
    expect(formula.isError).toBe(true);
    expect(texts(formula)[0]).toContain("layer 1, size: Unknown variable 'zzz'");
    expect(texts(formula)[0]).toContain("get_formula_reference");

    expect((await handleRender({})).isError).toBe(true);
    expect((await handleRender({ shipped: "nope" })).isError).toBe(true);
  });

  it("reports non-finite values as warnings and still renders", async () => {
    const r = await handleRender({ preset: asObject(makePreset({ layers: [{ shape: "circle", formulas: { size: "1 / 0" } }] })), width: 32 });
    expect(r.isError).toBeUndefined();
    expect((r.structuredContent as { warnings: string[] }).warnings.length).toBeGreaterThan(0);
    expect(texts(r)[0]).toContain("Warning");
  });
});

```

- [ ] **Step 2: Run to see it fail** (`./render` missing).

- [ ] **Step 3: Implement** `packages/mcp/src/tools/render.ts`:

```ts
import { exportSize } from "@gcc/core";
import {
  checkSeed, createPresetGrid, failure, renderPresetToPng, renderPresetToSvg, type RenderOptions,
} from "@gcc/node";
import {
  MCP_DEFAULT_WIDTH, MCP_MAX_CELL_LAYERS, MCP_MAX_PIXELS, MCP_MAX_PNG_BYTES, MCP_MAX_SVG_CELL_LAYERS, MCP_MAX_SVG_CHARS, MCP_MAX_WIDTH,
} from "../limits";
import { errorResult, failureResult, type ImageBlock, type TextBlock, type ToolResult } from "../results";
import { PRESET_HINT, resolvePresetSource, type PresetSourceArgs } from "../source";

export interface RenderArgs extends PresetSourceArgs {
  width?: number;
  transparent?: boolean;
  seed?: number;
  svg?: boolean;
}

const n = (value: number) => value.toLocaleString("en-US");
const kb = (bytes: number) => `${(bytes / 1024).toFixed(bytes < 10_240 ? 1 : 0)} KB`;

/**
 * render_preset: PNG as an image block (always), the SVG as a text block (when `svg` is true). Limits are this
 * server's own (limits.ts); core's risk checks run inside the library on top of them. Every refusal is an
 * `isError` result with one sentence naming the limit.
 */
export async function handleRender(args: RenderArgs): Promise<ToolResult> {
  try {
    const source = resolvePresetSource(args);
    if (!source.ok) return failureResult(source, PRESET_HINT);
    const { preset } = source;

    const width = args.width ?? MCP_DEFAULT_WIDTH;
    if (!Number.isInteger(width) || width < 1 || width > MCP_MAX_WIDTH) {
      return failureResult(failure("invalid", `width must be a whole number from 1 to ${MCP_MAX_WIDTH} (got ${width}); this tool returns the image inside the reply, so it is kept small`));
    }
    if (args.seed !== undefined) {
      const bad = checkSeed(args.seed);
      if (bad) return failureResult(bad);
    }
    const size = exportSize(createPresetGrid(preset.grid), width);
    if (size.width * size.height > MCP_MAX_PIXELS) {
      return failureResult(
        failure("limit", `the image would be ${n(size.width)} x ${n(size.height)} pixels (${n(size.width * size.height)}); the limit here is ${n(MCP_MAX_PIXELS)} pixels. Use a smaller width`)
      );
    }

    const options: RenderOptions = { width, transparent: args.transparent === true, seed: args.seed, maxCellLayers: MCP_MAX_CELL_LAYERS };
    const png = await renderPresetToPng(preset, options);
    if (!png.ok) return failureResult(png);
    if (png.data.byteLength > MCP_MAX_PNG_BYTES) {
      return failureResult(
        failure("limit", `the PNG is ${n(png.data.byteLength)} bytes; the limit here is ${n(MCP_MAX_PNG_BYTES)}. Use a smaller width or a simpler preset`)
      );
    }
    const warnings = [...png.warnings];

    let svgText: string | undefined;
    if (args.svg === true) {
      const svg = renderPresetToSvg(preset, { ...options, maxCellLayers: MCP_MAX_SVG_CELL_LAYERS });
      if (!svg.ok) {
        warnings.push(`The SVG was not included: ${svg.errors.join("; ")}`);
      } else if (svg.data.byteLength > MCP_MAX_SVG_CHARS) {
        warnings.push(`The SVG was not included: it is ${n(svg.data.byteLength)} characters; the limit here is ${n(MCP_MAX_SVG_CHARS)}.`);
      } else {
        svgText = Buffer.from(svg.data).toString("utf8");
        warnings.push(...svg.warnings.filter((w) => !warnings.includes(w)));
      }
    }

    const seed = args.seed ?? preset.seed;
    const name = preset.name ?? null;
    const summary =
      `Rendered${name ? ` "${name}"` : ""}: ${png.width} x ${png.height} px PNG (${kb(png.data.byteLength)}), seed ${seed}, ` +
      `${options.transparent ? "transparent" : "opaque"} background.` +
      (svgText !== undefined ? " The SVG follows as text." : "") +
      warnings.map((w) => `\nWarning: ${w}`).join("");

    const content: Array<TextBlock | ImageBlock> = [
      { type: "image", data: Buffer.from(png.data).toString("base64"), mimeType: "image/png" },
      { type: "text", text: summary },
    ];
    if (svgText !== undefined) content.push({ type: "text", text: svgText });
    return {
      content,
      structuredContent: {
        name, width: png.width, height: png.height, bytes: png.data.byteLength, seed,
        transparent: options.transparent === true, svgIncluded: svgText !== undefined, warnings,
      },
    };
  } catch (err) {
    return errorResult(`Internal error: ${err instanceof Error ? err.message : String(err)}`);
  }
}
```

- [ ] **Step 4: Run.** Expected: pass (the PNG tests take a few seconds). Likely adjustments: (a) `1 / 0` in the non-finite test: if mathjs rejects it or the library does not warn, use a formula that produces `NaN` (for example `sqrt(0 - 1)`) and read `packages/node/src/frame.ts` for the exact warning; fix the TEST. (b) `Number.NaN` width: `Number.isInteger(NaN)` is false, so it is refused; the message prints `got NaN`. (c) The `seed: 1.5` case relies on `checkSeed`. (d) the "byte limit" test cannot be forced reliably here; it is deliberately tolerant and Task 11 measures; if Task 11 finds a preset that crosses 2,000,000 bytes at 1600 px, replace the branchy test with that preset and a hard `isError` expectation (test first).

- [ ] **Step 5: Mutation checks** (record results in the commit body): (1) in `render.ts` change `width > MCP_MAX_WIDTH` to `width > MCP_MAX_WIDTH * 100`: the width test must fail; restore. (2) Remove the pixel check block: the tall-grid test must fail; restore. (3) Remove the `maxCellLayers: MCP_MAX_CELL_LAYERS` option: the "too much work" test must fail (the library default is 2,500,000, so a 250,001 cell-layer grid would render for several seconds and the test sees no error); restore. Use `git checkout -- packages/mcp/src/tools/render.ts` only if the file is committed; since it is new and uncommitted, edit back by hand and re-run the file's tests.

- [ ] **Step 6: Commit** (`git add packages/mcp`): `feat(mcp): the render_preset handler with chat-sized limits`.

**As built (Task 6).** Implemented as written; the test file failed first (`./render` missing), then all 13 tests passed on the first run (no test needed adjusting: `1 / 0` does produce a warning, and the library's own message contains "Too much work"). Only change: a non-null assertion in the "default width" test (`readPngHeader(...)!.width`) because the function can return null. Mutation checks, all restored: (1) `width > MCP_MAX_WIDTH * 100` failed "refuses a width over the limit"; (2) removing the pixel check failed the tall-grid test; (3) removing `maxCellLayers` failed "refuses too much work" (that run took about 2 s). The byte-limit test stays tolerant (Task 11 measures).

---

### Task 7: The `save_preset` handler

**Files:**
- Create: `packages/mcp/src/tools/save.ts`, `save.test.ts`

- [ ] **Step 1: Write the failing tests** `packages/mcp/src/tools/save.test.ts`:

```ts
import { mkdir, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parsePreset, serializePreset } from "@gcc/core";
import { parsePresetText } from "@gcc/node";
import { makePreset } from "@gcc/node/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MCP_MAX_PRESET_CHARS } from "../limits";
import { makeTempDir } from "../testing/helpers";
import { handleSave } from "./save";

const asObject = (p: ReturnType<typeof makePreset>) => JSON.parse(serializePreset(p)) as Record<string, unknown>;
const text = (r: { content: Array<{ type: string; text?: string }> }) => r.content.map((c) => c.text ?? "").join("\n");

describe("handleSave", () => {
  let root: string;
  let dir: string; // the configured preset folder, one level inside root so escapes are visible
  beforeEach(async () => {
    root = await makeTempDir();
    dir = join(root, "presets");
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("refuses to save when no folder is configured, saying how to enable it, and writes nothing", async () => {
    const r = await handleSave({ preset: asObject(makePreset()) }, { presetDir: undefined });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain("--preset-dir");
    expect(text(r)).toContain("GCC_PRESET_DIR");
    expect(await readdir(root)).toEqual([]);
  });

  it("saves into the folder (created on first use) under a name made from the preset name", async () => {
    const preset = makePreset({ name: "My Dots" });
    const r = await handleSave({ preset: asObject(preset) }, { presetDir: dir });
    expect(r.isError).toBeUndefined();
    expect(await readdir(dir)).toEqual(["My-Dots.gcc.json"]);
    const saved = await readFile(join(dir, "My-Dots.gcc.json"), "utf8");
    expect(saved).toBe(serializePreset(preset));
    expect(parsePresetText(saved).ok).toBe(true);
    expect(r.structuredContent).toMatchObject({ saved: true, fileName: "My-Dots.gcc.json", path: join(dir, "My-Dots.gcc.json"), bytes: Buffer.byteLength(saved), overwritten: false, name: "My Dots" });
    expect(text(r)).toContain(join(dir, "My-Dots.gcc.json"));
  });

  it("uses fileName when given, and says when it had to change it", async () => {
    const r = await handleSave({ preset: asObject(makePreset()), fileName: "my dots v2.json" }, { presetDir: dir });
    expect(await readdir(dir)).toEqual(["my-dots-v2.gcc.json"]);
    expect(text(r)).toContain("my-dots-v2.gcc.json");
    expect(r.structuredContent).toMatchObject({ fileName: "my-dots-v2.gcc.json", requestedName: "my dots v2.json" });
  });

  it("saves a shipped preset by name", async () => {
    const r = await handleSave({ shipped: "honeycomb-flat" }, { presetDir: dir });
    expect(r.isError).toBeUndefined();
    expect(await readdir(dir)).toEqual(["Honeycomb-flat-top-hex-grid.gcc.json"]);
  });

  it("never writes outside the folder, whatever the file name or preset name is", async () => {
    const hostile = ["../../evil", "..\\..\\evil", "../evil.gcc.json", "a/b/c", "C:\\Windows\\evil", "/etc/evil", "..", "...", "nul", "con.txt", "x".repeat(300)];
    for (const [i, fileName] of hostile.entries()) {
      const r = await handleSave({ preset: asObject(makePreset({ name: `p${i}` })), fileName }, { presetDir: dir });
      expect(r.isError, fileName).toBeUndefined();
    }
    // a hostile preset NAME with no fileName
    expect((await handleSave({ preset: asObject(makePreset({ name: "../../../outside" })) }, { presetDir: dir })).isError).toBeUndefined();

    expect(await readdir(root)).toEqual(["presets"]); // nothing next to the folder
    const files = await readdir(dir);
    expect(files.length).toBe(hostile.length + 1);
    for (const f of files) {
      expect(f).toMatch(/^[A-Za-z0-9._-]+\.gcc\.json$/);
      expect(resolve(dir, f).startsWith(dir)).toBe(true);
    }
  });

  it("does not overwrite by default, names the file, and leaves it unchanged", async () => {
    await handleSave({ preset: asObject(makePreset({ name: "A", seed: 1 })), fileName: "same" }, { presetDir: dir });
    const before = await readFile(join(dir, "same.gcc.json"), "utf8");
    const r = await handleSave({ preset: asObject(makePreset({ name: "B", seed: 2 })), fileName: "same" }, { presetDir: dir });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain("same.gcc.json");
    expect(text(r)).toContain("overwrite");
    expect(await readFile(join(dir, "same.gcc.json"), "utf8")).toBe(before);
    expect(await readdir(dir)).toEqual(["same.gcc.json"]);
  });

  it("overwrites with overwrite: true, atomically (no temp file left)", async () => {
    await handleSave({ preset: asObject(makePreset({ name: "A", seed: 1 })), fileName: "same" }, { presetDir: dir });
    const r = await handleSave({ preset: asObject(makePreset({ name: "B", seed: 2 })), fileName: "same", overwrite: true }, { presetDir: dir });
    expect(r.isError).toBeUndefined();
    expect(r.structuredContent).toMatchObject({ overwritten: true });
    expect((parsePreset(JSON.parse(await readFile(join(dir, "same.gcc.json"), "utf8"))) as { ok: true; preset: { seed: number } }).preset.seed).toBe(2);
    expect(await readdir(dir)).toEqual(["same.gcc.json"]);
  });

  it("refuses to replace something that is not a regular file, even with overwrite", async () => {
    await mkdir(join(dir, "taken.gcc.json"), { recursive: true });
    const r = await handleSave({ preset: asObject(makePreset()), fileName: "taken", overwrite: true }, { presetDir: dir });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain("not a regular file");
  });

  it("does not follow a symlink in the target place (skipped where symlinks are not allowed)", async () => {
    const outside = join(root, "outside.txt");
    await writeFile(outside, "keep me");
    await mkdir(dir, { recursive: true });
    try {
      await symlink(outside, join(dir, "link.gcc.json"));
    } catch {
      return; // Windows without the privilege to create symlinks
    }
    const r = await handleSave({ preset: asObject(makePreset()), fileName: "link", overwrite: true }, { presetDir: dir });
    expect(r.isError).toBe(true);
    expect(await readFile(outside, "utf8")).toBe("keep me");
  });

  it("does not save a preset that is invalid or whose formulas do not compile", async () => {
    const schema = await handleSave({ preset: { version: 1 } }, { presetDir: dir });
    expect(schema.isError).toBe(true);
    const formula = await handleSave({ preset: asObject(makePreset({ layers: [{ shape: "circle", formulas: { size: "nope(" } }] })) }, { presetDir: dir });
    expect(formula.isError).toBe(true);
    expect(text(formula)).toContain("layer 1, size");
    expect(await readdir(root)).not.toContain("presets"); // not even the folder is created for a refused request
  });

  it("refuses a file over the size limit", async () => {
    const huge = makePreset({ name: "x".repeat(MCP_MAX_PRESET_CHARS) });
    const r = await handleSave({ preset: asObject(huge) }, { presetDir: dir });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/1,000,000/);
  });

  it("reports a request problem (neither input) as an error and writes nothing", async () => {
    expect((await handleSave({}, { presetDir: dir })).isError).toBe(true);
    expect(await readdir(root)).toEqual([]);
  });

  it("reports an unusable folder as an io error", async () => {
    const file = join(root, "a-file");
    await writeFile(file, "x");
    const r = await handleSave({ preset: asObject(makePreset()) }, { presetDir: join(file, "sub") });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/Could not read or write a file/);
  });
});
```

(The `preset name` that is 1,000,000 characters long fails the schema's own name limit before the size check in the real library, which would still produce an error mentioning a limit. If the error text lacks `1,000,000`, make the test build a valid preset that is large through many layers or long formulas instead: 32 layers x 14 formulas x 2000 characters is about 900,000 characters, under 1,000,000, so reach the limit with an inline text that is padded with whitespace instead: `preset: serializePreset(makePreset()) + " ".repeat(MCP_MAX_PRESET_CHARS)`, which is refused by `pickSource` with the 1,000,000 text. Use whichever is deterministic and say which in an "As built" note.)

- [ ] **Step 2: Run to see it fail** (`./save` missing).

- [ ] **Step 3: Implement** `packages/mcp/src/tools/save.ts`:

```ts
import { randomBytes } from "node:crypto";
import { lstat, mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { serializePreset } from "@gcc/core";
import { describeFsError, failure, validatePreset } from "@gcc/node";
import { MCP_MAX_PRESET_CHARS } from "../limits";
import { errorResult, failureResult, textResult, type ToolResult } from "../results";
import { safePresetFileName } from "../safeName";
import { PRESET_HINT, resolvePresetSource, type PresetSourceArgs } from "../source";

export interface SaveArgs extends PresetSourceArgs {
  /** File name without folder; sanitised. Default: from the preset's name. */
  fileName?: string;
  overwrite?: boolean;
}

export interface SaveDeps {
  /** Absolute folder from the server's configuration; undefined means saving is switched off. */
  presetDir: string | undefined;
}

export const SAVE_DISABLED_MESSAGE =
  "Saving is not configured on this server, so nothing was saved. The person running the server enables it by starting it with --preset-dir <absolute folder> or by setting the GCC_PRESET_DIR environment variable, then restarting the server.";

const n = (value: number) => value.toLocaleString("en-US");

/**
 * save_preset: write a validated preset into the one configured folder. The caller never supplies a path, only
 * a file name, which is reduced to letters, digits and `._-` (safeName.ts); an existing file is never replaced
 * unless `overwrite` is true, and then only through a temp file and a rename, and only if it is a regular file.
 */
export async function handleSave(args: SaveArgs, deps: SaveDeps): Promise<ToolResult> {
  try {
    if (deps.presetDir === undefined) return errorResult(SAVE_DISABLED_MESSAGE);
    const dir = resolve(deps.presetDir);

    const source = resolvePresetSource(args);
    if (!source.ok) return failureResult(source, PRESET_HINT);
    const checked = validatePreset(source.preset);
    if (!checked.ok) return failureResult(checked);
    const text = serializePreset(source.preset);
    if (text.length > MCP_MAX_PRESET_CHARS) {
      return failureResult(failure("limit", `the saved file would be ${n(text.length)} characters; the limit here is ${n(MCP_MAX_PRESET_CHARS)}`));
    }

    const requested = args.fileName;
    const fileName = safePresetFileName(requested ?? source.preset.name);
    const target = join(dir, fileName);
    if (dirname(resolve(target)) !== dir) {
      return errorResult("Internal error: the file name resolved outside the preset folder; nothing was saved."); // cannot happen: defence in depth
    }
    const overwrite = args.overwrite === true;
    const exists = (): ToolResult =>
      errorResult(`'${fileName}' already exists in the preset folder, so nothing was saved. Pass overwrite: true to replace it, or choose another fileName.`);

    try {
      await mkdir(dir, { recursive: true });
    } catch (err) {
      return failureResult(failure("io", `cannot use the preset folder '${dir}': ${describeFsError(err)}`));
    }

    let existed = false;
    try {
      const info = await lstat(target);
      existed = true;
      if (!overwrite) return exists();
      if (!info.isFile()) return errorResult(`'${fileName}' exists and is not a regular file (a folder or a link), so nothing was saved. Choose another fileName.`);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") return failureResult(failure("io", `cannot write '${fileName}': ${describeFsError(err)}`));
    }

    try {
      if (!overwrite) {
        await writeFile(target, text, { encoding: "utf8", flag: "wx" }); // fails if the file appeared since the check
      } else {
        const temp = join(dir, `.${fileName}.${randomBytes(4).toString("hex")}.tmp`);
        await writeFile(temp, text, { encoding: "utf8", flag: "wx" });
        try {
          await rename(temp, target);
        } catch (err) {
          await rm(temp, { force: true });
          throw err;
        }
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "EEXIST") return exists();
      return failureResult(failure("io", `cannot write '${fileName}': ${describeFsError(err)}`));
    }

    const bytes = Buffer.byteLength(text, "utf8");
    const name = source.preset.name ?? null;
    const changed = requested !== undefined && requested !== fileName;
    return textResult(
      `Saved${name ? ` "${name}"` : ""} as ${target} (${n(bytes)} bytes${existed ? ", replaced the existing file" : ""}).${changed ? ` The requested name '${requested}' was changed to a safe file name.` : ""}`,
      { saved: true, name, fileName, ...(requested !== undefined ? { requestedName: requested } : {}), path: target, bytes, overwritten: existed }
    );
  } catch (err) {
    return errorResult(`Internal error: ${err instanceof Error ? err.message : String(err)}`);
  }
}
```

- [ ] **Step 4: Run.** Expected: pass. Notes: `readdir(root)` is `[]` for the first test because the temp dir starts empty and nothing is created; for "not even the folder is created" the order of checks above (validate before `mkdir`) is what makes it pass. On Windows the symlink test is skipped when creating a symlink is not permitted; record whether it ran.

- [ ] **Step 5: Mutation checks** (record each): (1) in `save.ts` replace `safePresetFileName(requested ?? source.preset.name)` with `requested ?? source.preset.name ?? "preset"` (no sanitising, no extension): the traversal test must fail (and so must the extension assertions); restore. (2) change the default write flag `"wx"` to `"w"` and delete the `if (!overwrite) return exists();` line: the no-overwrite test must fail; restore. (3) replace `lstat` with `stat` is not detectable on Windows without symlinks; skip. (4) move the `mkdir` before the validation: the "not even the folder is created" assertion must fail; restore.

- [ ] **Step 6: Commit** (`git add packages/mcp`): `feat(mcp): the save_preset handler with path-safe, no-overwrite saving`.

**As built (Task 7).** `save.ts` implemented exactly as written; no product code was corrected. Test corrections: (1) in the plan's hostile-names test several names sanitise to the same file (`../../evil` and `..\..\evil` both become `evil`, `..` and `...` both `preset`), so the second save was correctly refused as "already exists"; the names were made distinct (`evil2`, `evil3`, `...x`) so the count assertion `hostile.length + 1` holds. (2) The size-limit test uses the plan's deterministic alternative: inline text `serializePreset(makePreset()) + " ".repeat(MCP_MAX_PRESET_CHARS)`, refused by `pickSource` with the 1,000,000 text; it also asserts nothing was created. (3) Three tests added: Windows name tricks (`a.gcc.json:stream`, `x:y`, `C:evil`, `aux`, `COM1.v2`, `LPT9`, trailing dots and spaces, `CON.gcc.json`), case-only differences (on a case-insensitive file system the second save is refused, the original kept, and an overwrite leaves exactly one file), and an overwrite while the old file is held open (here `rename` over an open file gives EPERM, which comes back as an io error with no temp file left). By hand on this machine: symlink creation is EPERM, so the symlink test returns early (skipped); a rename onto a file whose name differs only in case renames the entry to the new case; a raw `name:stream` write would create a stream, which is why the sanitiser must remove `:` (it does). Mutation checks (all restored): no sanitising failed 10 tests; `wx` to `w` plus no exists check failed 2; `mkdir` before validation failed 3 (the invalid-preset test among them). mcp tests: 66 + 16 = 82.

---

### Task 8: The `list_saved_presets` and `load_preset` handlers

**Files:**
- Modify: `packages/mcp/src/limits.ts` (two constants)
- Create: `packages/mcp/src/tools/saved.ts`, `saved.test.ts`

Both tools work on the configured preset folder only (the one `save_preset` writes into), so an agent can find, read back and edit what it saved earlier, also in a later session. Rules shared with `save_preset`: an unset folder means an `isError` result that says how to configure it; the caller never supplies a path, only a file name; nothing outside the folder is ever read; only regular files (never links or folders); size-capped. One deliberate difference: `save_preset` SANITISES a file name (it is creating a file, so it may choose the final name and reports it), while `load_preset` REFUSES a name that is not already a plain safe name (it is selecting an existing file, and quietly loading a different file than the one asked for would be worse than an error). Consequence: files that were put into the folder by hand with other names (spaces, accents, more than 60 characters, leading dot) are neither listed nor loadable; rename them.

- [ ] **Step 1: Add the constants** to `packages/mcp/src/limits.ts`:

```ts
/** list_saved_presets reports at most this many files (sorted by name) and says when there are more. */
export const MCP_MAX_LISTED_FILES = 200;
/** list_saved_presets opens a file to read its name and grid only up to this size; bigger ones are listed without details. */
export const MCP_MAX_LIST_INSPECT_BYTES = 100_000;
```

- [ ] **Step 2: Write the failing tests** `packages/mcp/src/tools/saved.test.ts`:

```ts
import { mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { serializePreset } from "@gcc/core";
import { parsePresetText } from "@gcc/node";
import { makePreset } from "@gcc/node/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MCP_MAX_LISTED_FILES, MCP_MAX_LIST_INSPECT_BYTES, MCP_MAX_PRESET_CHARS } from "../limits";
import { makeTempDir } from "../testing/helpers";
import { handleSave } from "./save";
import { handleListSaved, handleLoad } from "./saved";

const text = (r: { content: Array<{ type: string; text?: string }> }) => r.content.map((c) => c.text ?? "").join("\n");
type Entry = { fileName: string; bytes: number; valid?: boolean; name?: string; grid?: { kind: string; cols: number; rows: number }; layers?: number; sliders?: number; error?: string; note?: string };
const entries = (r: { structuredContent?: Record<string, unknown> }) => (r.structuredContent as { presets: Entry[] }).presets;

describe("saved presets", () => {
  let root: string;
  let dir: string;
  beforeEach(async () => {
    root = await makeTempDir();
    dir = join(root, "presets");
    await mkdir(dir);
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });
  const put = (name: string, preset = makePreset({ name: name.replace(/\.(gcc\.)?json$/i, "") })) => writeFile(join(dir, name), serializePreset(preset));

  describe("handleListSaved", () => {
    it("is an error with instructions when no folder is configured", async () => {
      const r = await handleListSaved({}, { presetDir: undefined });
      expect(r.isError).toBe(true);
      expect(text(r)).toContain("--preset-dir");
      expect(text(r)).toContain("GCC_PRESET_DIR");
    });

    it("says nothing is saved yet when the folder does not exist (not an error)", async () => {
      const r = await handleListSaved({}, { presetDir: join(root, "nope") });
      expect(r.isError).toBeUndefined();
      expect(entries(r)).toEqual([]);
      expect(text(r)).toContain("does not exist yet");
    });

    it("lists .gcc.json and .json presets sorted by name with name, grid, layers, sliders and size", async () => {
      const hexy = makePreset({ name: "Hexy", grid: { kind: "hex-flat", cols: 4, rows: 3 } });
      await put("b-hex.gcc.json", hexy);
      await put("a-dots.gcc.json", makePreset({ name: "Dots" }));
      await put("plain.json", makePreset({ name: "Plain" }));
      const r = await handleListSaved({}, { presetDir: dir });
      expect(r.isError).toBeUndefined();
      const list = entries(r);
      expect(list.map((e) => e.fileName)).toEqual(["a-dots.gcc.json", "b-hex.gcc.json", "plain.json"]);
      expect(list[1]).toMatchObject({ valid: true, name: "Hexy", grid: { kind: "hex-flat", cols: 4, rows: 3 }, layers: 1, sliders: 0 });
      expect(list[1].bytes).toBe(Buffer.byteLength(serializePreset(hexy)));
      expect(text(r)).toContain("b-hex.gcc.json");
      expect(text(r)).toContain("Hexy");
    });

    it("is not recursive and ignores folders, other extensions, temp files, unsafe names and links", async () => {
      await put("good.gcc.json");
      await mkdir(join(dir, "sub"));
      await writeFile(join(dir, "sub", "inner.gcc.json"), serializePreset(makePreset()));
      await mkdir(join(dir, "folder.gcc.json"));
      await writeFile(join(dir, "notes.txt"), "x");
      await writeFile(join(dir, ".good.gcc.json.1a2b3c4d.tmp"), "x");
      await writeFile(join(dir, ".hidden.json"), serializePreset(makePreset()));
      await writeFile(join(dir, "has space.json"), serializePreset(makePreset()));
      try {
        await symlink(join(dir, "good.gcc.json"), join(dir, "link.gcc.json"));
      } catch {
        // symlinks not permitted here: the rest of the test still runs
      }
      const r = await handleListSaved({}, { presetDir: dir });
      expect(entries(r).map((e) => e.fileName)).toEqual(["good.gcc.json"]);
    });

    it("lists an invalid file as invalid, with the first problem, and does not fail", async () => {
      await writeFile(join(dir, "broken.gcc.json"), "{ not json");
      await writeFile(join(dir, "schema.gcc.json"), JSON.stringify({ version: 1, grid: { kind: "square", cols: 0, rows: 1 } }));
      const list = entries(await handleListSaved({}, { presetDir: dir }));
      expect(list.find((e) => e.fileName === "broken.gcc.json")).toMatchObject({ valid: false });
      expect(list.find((e) => e.fileName === "broken.gcc.json")!.error).toContain("not valid JSON");
      expect(list.find((e) => e.fileName === "schema.gcc.json")!.error).toContain("grid.cols");
    });

    it("does not open big files, and says so", async () => {
      await writeFile(join(dir, "big.gcc.json"), " ".repeat(MCP_MAX_LIST_INSPECT_BYTES + 1));
      const [e] = entries(await handleListSaved({}, { presetDir: dir }));
      expect(e).toMatchObject({ fileName: "big.gcc.json", bytes: MCP_MAX_LIST_INSPECT_BYTES + 1 });
      expect(e.valid).toBeUndefined();
      expect(e.note).toContain("load_preset");
    });

    it("stops at the listing limit and says there are more", async () => {
      for (let i = 0; i < MCP_MAX_LISTED_FILES + 1; i++) await writeFile(join(dir, `p${String(i).padStart(4, "0")}.gcc.json`), serializePreset(makePreset()));
      const r = await handleListSaved({}, { presetDir: dir });
      expect(entries(r)).toHaveLength(MCP_MAX_LISTED_FILES);
      expect((r.structuredContent as { truncated: boolean }).truncated).toBe(true);
      expect(text(r)).toContain("more");
    });
  });

  describe("handleLoad", () => {
    it("is an error with instructions when no folder is configured", async () => {
      const r = await handleLoad({ fileName: "x" }, { presetDir: undefined });
      expect(r.isError).toBe(true);
      expect(text(r)).toContain("--preset-dir");
    });

    it("loads by the listed name or by the name without extension, returning the JSON as text and structured content", async () => {
      const preset = makePreset({ name: "Dots" });
      await put("dots.gcc.json", preset);
      for (const fileName of ["dots.gcc.json", "dots", "dots.GCC.JSON"]) {
        const r = await handleLoad({ fileName }, { presetDir: dir });
        expect(r.isError, fileName).toBeUndefined();
        const s = r.structuredContent as { fileName: string; name: string; json: string; path: string; bytes: number };
        expect(s).toMatchObject({ fileName: "dots.gcc.json", name: "Dots", path: join(dir, "dots.gcc.json") });
        expect(s.json).toBe(serializePreset(preset));
        expect(text(r)).toContain(s.json);
        expect(parsePresetText(s.json).ok).toBe(true);
      }
    });

    it("loads a plain .json file", async () => {
      await put("plain.json");
      expect((await handleLoad({ fileName: "plain.json" }, { presetDir: dir })).structuredContent).toMatchObject({ fileName: "plain.json" });
    });

    it("never reads outside the folder: hostile names are refused, and a real file outside is not returned", async () => {
      await writeFile(join(root, "secret.gcc.json"), serializePreset(makePreset({ name: "SECRET" })));
      await writeFile(join(root, "secret.json"), serializePreset(makePreset({ name: "SECRET" })));
      const hostile = [
        "../secret", "../secret.gcc.json", "..\\secret.gcc.json", "../../secret", "a/../../secret",
        join(root, "secret.gcc.json"), join(root, "secret"), "/etc/passwd", "C:\\Windows\\win.ini", "\\\\server\\share\\x",
        "..", ".", "", "   ", "secret.gcc.json:stream", "sub/inner", "con", "nul.txt", "x".repeat(300),
      ];
      for (const fileName of hostile) {
        const r = await handleLoad({ fileName }, { presetDir: dir });
        expect(r.isError, JSON.stringify(fileName)).toBe(true);
        expect(JSON.stringify(r), JSON.stringify(fileName)).not.toContain("SECRET");
      }
    });

    it("says what to do when the file is not there", async () => {
      const r = await handleLoad({ fileName: "missing" }, { presetDir: dir });
      expect(r.isError).toBe(true);
      expect(text(r)).toContain("list_saved_presets");
      expect((await handleLoad({ fileName: "missing" }, { presetDir: join(root, "no-such-folder") })).isError).toBe(true);
    });

    it("refuses a folder and a link as not regular files", async () => {
      await mkdir(join(dir, "folder.gcc.json"));
      const folder = await handleLoad({ fileName: "folder" }, { presetDir: dir });
      expect(folder.isError).toBe(true);
      expect(text(folder)).toContain("not a regular file");
      await put("target.gcc.json");
      try {
        await symlink(join(dir, "target.gcc.json"), join(dir, "link.gcc.json"));
      } catch {
        return; // symlinks not permitted here
      }
      const link = await handleLoad({ fileName: "link" }, { presetDir: dir });
      expect(link.isError).toBe(true);
      expect(text(link)).toContain("not a regular file");
    });

    it("reports an invalid file or one with a bad formula as an error with the reasons", async () => {
      await writeFile(join(dir, "broken.gcc.json"), "{ not json");
      const broken = await handleLoad({ fileName: "broken" }, { presetDir: dir });
      expect(broken.isError).toBe(true);
      expect(text(broken)).toContain("not valid JSON");
      await put("formula.gcc.json", makePreset({ layers: [{ shape: "circle", formulas: { size: "nope(" } }] }));
      const formula = await handleLoad({ fileName: "formula" }, { presetDir: dir });
      expect(formula.isError).toBe(true);
      expect(text(formula)).toContain("layer 1, size");
    });

    it("refuses a file over the size limit without returning it", async () => {
      await writeFile(join(dir, "huge.gcc.json"), serializePreset(makePreset()) + " ".repeat(MCP_MAX_PRESET_CHARS));
      const r = await handleLoad({ fileName: "huge" }, { presetDir: dir });
      expect(r.isError).toBe(true);
      expect(text(r)).toContain("1,000,000");
    });

    it("round-trips what save_preset wrote (same name rules)", async () => {
      const preset = makePreset({ name: "Round trip" });
      const saved = await handleSave({ preset: JSON.parse(serializePreset(preset)) as Record<string, unknown> }, { presetDir: dir });
      const { fileName } = saved.structuredContent as { fileName: string };
      expect(entries(await handleListSaved({}, { presetDir: dir })).map((e) => e.fileName)).toEqual([fileName]);
      expect((await handleLoad({ fileName }, { presetDir: dir })).structuredContent).toMatchObject({ json: serializePreset(preset) });
    });
  });
});
```

- [ ] **Step 3: Run to see it fail** (`./saved` missing).

- [ ] **Step 4: Implement** `packages/mcp/src/tools/saved.ts`:

```ts
import { lstat, readdir, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { serializePreset } from "@gcc/core";
import { describeFsError, failure, parsePresetText, validatePreset } from "@gcc/node";
import { MCP_MAX_LIST_INSPECT_BYTES, MCP_MAX_LISTED_FILES, MCP_MAX_PRESET_CHARS } from "../limits";
import { errorResult, failureResult, textResult, type ToolResult } from "../results";
import { safePresetFileName } from "../safeName";
import type { SaveDeps } from "./save";

export const NO_FOLDER_MESSAGE =
  "No preset folder is configured on this server, so there is nothing to list or load. The person running the server enables it by starting it with --preset-dir <absolute folder> or by setting the GCC_PRESET_DIR environment variable, then restarting the server.";

/** The names save_preset produces (and a plain .json): no leading dot (temp files) or dash, only safe characters. */
const LISTABLE = /^[A-Za-z0-9_][A-Za-z0-9._-]*\.json$/i;

const n = (value: number) => value.toLocaleString("en-US");
const internal = (err: unknown) => errorResult(`Internal error: ${err instanceof Error ? err.message : String(err)}`);

interface Entry {
  fileName: string;
  bytes: number;
  valid?: boolean;
  name?: string | null;
  grid?: { kind: string; cols: number; rows: number };
  layers?: number;
  sliders?: number;
  error?: string;
  note?: string;
}

/** list_saved_presets: the presets in the configured folder (not recursive), sorted by file name. */
export async function handleListSaved(_args: Record<string, never>, deps: SaveDeps): Promise<ToolResult> {
  try {
    if (deps.presetDir === undefined) return errorResult(NO_FOLDER_MESSAGE);
    const dir = resolve(deps.presetDir);
    let names: string[];
    try {
      names = await readdir(dir);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        return textResult(`The preset folder ${dir} does not exist yet: nothing has been saved.`, { folder: dir, presets: [], truncated: false });
      }
      return failureResult(failure("io", `cannot read the preset folder '${dir}': ${describeFsError(err)}`));
    }
    const candidates = names.filter((f) => LISTABLE.test(f)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const presets: Entry[] = [];
    let truncated = false;
    for (const fileName of candidates) {
      let info;
      try {
        info = await lstat(join(dir, fileName));
      } catch {
        continue; // removed while listing
      }
      if (!info.isFile()) continue; // folders and links are not presets
      if (presets.length >= MCP_MAX_LISTED_FILES) {
        truncated = true;
        break;
      }
      if (info.size > MCP_MAX_LIST_INSPECT_BYTES) {
        presets.push({ fileName, bytes: info.size, note: `larger than ${n(MCP_MAX_LIST_INSPECT_BYTES)} bytes, so not opened here; use load_preset to read it` });
        continue;
      }
      let content: string;
      try {
        content = await readFile(join(dir, fileName), "utf8");
      } catch (err) {
        presets.push({ fileName, bytes: info.size, valid: false, error: `cannot read: ${describeFsError(err)}` });
        continue;
      }
      const parsed = parsePresetText(content);
      if (!parsed.ok) {
        presets.push({ fileName, bytes: info.size, valid: false, error: parsed.errors[0] });
        continue;
      }
      const p = parsed.preset;
      presets.push({
        fileName, bytes: info.size, valid: true, name: p.name ?? null,
        grid: { kind: p.grid.kind, cols: p.grid.cols, rows: p.grid.rows }, layers: p.layers.length, sliders: p.sliders.length,
      });
    }
    const lines = presets.map((e) =>
      e.valid === true
        ? `- ${e.fileName}: ${e.name ? `"${e.name}" ` : ""}(${e.grid!.kind} grid ${e.grid!.cols} x ${e.grid!.rows}, ${e.layers} layer${e.layers === 1 ? "" : "s"}, ${e.sliders} slider${e.sliders === 1 ? "" : "s"}, ${n(e.bytes)} bytes)`
        : e.valid === false
          ? `- ${e.fileName}: not a valid preset (${e.error})`
          : `- ${e.fileName}: ${n(e.bytes)} bytes, ${e.note}`
    );
    const head = presets.length === 0 ? `No presets in ${dir}.` : `${presets.length} saved preset${presets.length === 1 ? "" : "s"} in ${dir}. Use a file name with load_preset.`;
    const tail = truncated ? `\nThere are more files than the ${MCP_MAX_LISTED_FILES} listed here.` : "";
    return textResult(`${head}${lines.length ? `\n${lines.join("\n")}` : ""}${tail}`, { folder: dir, presets, truncated });
  } catch (err) {
    return internal(err);
  }
}

export interface LoadArgs {
  fileName: string;
}

/**
 * load_preset: read one saved preset by file name. The name must already be a plain safe name (what
 * list_saved_presets shows, with or without the extension): anything that save_preset would have to change to make
 * it safe is REFUSED rather than quietly turned into a different file, so a hostile name can never select a file.
 */
export async function handleLoad(args: LoadArgs, deps: SaveDeps): Promise<ToolResult> {
  try {
    if (deps.presetDir === undefined) return errorResult(NO_FOLDER_MESSAGE);
    const dir = resolve(deps.presetDir);
    const given = (args.fileName ?? "").trim();
    const m = /^(.*?)(\.gcc\.json|\.json)?$/is.exec(given)!;
    const stem = m[1];
    const ext = m[2]?.toLowerCase();
    if (stem === "" || safePresetFileName(stem) !== `${stem}.gcc.json`) {
      const fixed = given === "" ? "" : ` (save_preset would turn it into '${safePresetFileName(given)}')`;
      return errorResult(`'${given}' is not a plain preset file name${fixed}. Use a name from list_saved_presets; no folders or special characters.`);
    }
    const candidates = ext === ".gcc.json" ? [`${stem}.gcc.json`] : ext === ".json" ? [`${stem}.json`] : [`${stem}.gcc.json`, `${stem}.json`];
    for (const fileName of candidates) {
      const target = join(dir, fileName);
      if (dirname(resolve(target)) !== dir) return errorResult("Internal error: the file name resolved outside the preset folder; nothing was read."); // defence in depth
      let info;
      try {
        info = await lstat(target);
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (code === "ENOENT" || code === "ENOTDIR") continue;
        return failureResult(failure("io", `cannot read '${fileName}': ${describeFsError(err)}`));
      }
      if (!info.isFile()) return errorResult(`'${fileName}' is not a regular file (a folder or a link), so it was not read.`);
      if (info.size > MCP_MAX_PRESET_CHARS * 4) {
        return failureResult(failure("limit", `'${fileName}' is ${n(info.size)} bytes; the limit here is ${n(MCP_MAX_PRESET_CHARS)} characters`));
      }
      let content: string;
      try {
        content = await readFile(target, "utf8");
      } catch (err) {
        return failureResult(failure("io", `cannot read '${fileName}': ${describeFsError(err)}`));
      }
      if (content.length > MCP_MAX_PRESET_CHARS) {
        return failureResult(failure("limit", `'${fileName}' is ${n(content.length)} characters; the limit here is ${n(MCP_MAX_PRESET_CHARS)}`));
      }
      const parsed = parsePresetText(content);
      if (!parsed.ok) return failureResult(failure(parsed.kind, ...parsed.errors.map((e) => `${fileName}: ${e}`)));
      const checked = validatePreset(parsed.preset);
      if (!checked.ok) return failureResult(failure(checked.kind, ...checked.errors.map((e) => `${fileName}: ${e}`)));
      const json = serializePreset(parsed.preset);
      const name = parsed.preset.name ?? null;
      return textResult(`Loaded '${fileName}'${name ? ` ("${name}")` : ""}. The preset JSON:\n${json}`, {
        fileName, path: target, name, bytes: info.size, json,
      });
    }
    return errorResult(`No saved preset named '${given}' in the preset folder. Use list_saved_presets to see what is there.`);
  } catch (err) {
    return internal(err);
  }
}
```

- [ ] **Step 5: Run.** Expected: pass. If the `con`, `nul.txt` or 300-character names are not refused, the cause is `safePresetFileName` (Task 4): fix the product, not the test. The regex `m` always matches (the `s` flag lets `.` match newlines), hence the `!`.

- [ ] **Step 6: Mutation checks** (record each): (1) in `handleLoad` delete the `safePresetFileName(stem) !== ...` condition (keep `stem === ""`): the hostile-names test must fail (the file outside the folder is read for `../secret`); restore. (2) Delete the `info.isFile()` check: the folder case fails (it asserts `not a regular file`, so the mutation is caught even on Windows without symlink rights); restore. (3) Delete the `info.size > MCP_MAX_PRESET_CHARS * 4` and `content.length` checks: the huge-file test must fail; restore. (4) In `handleListSaved` remove the `LISTABLE` filter: the listing test (temp files, hidden, unsafe names) must fail; restore. (5) Remove the `MCP_MAX_LISTED_FILES` cut: the truncation test must fail; restore.

- [ ] **Step 7: Commit** (`git add packages/mcp`): `feat(mcp): the list_saved_presets and load_preset handlers`.

**As built (Task 8).** `saved.ts` and the `limits.ts` constants implemented exactly as written; no product code was corrected. Tests: the plan's 16 plus one for Windows name tricks on load (`dots.gcc.json.`, `dots..`, `dots. .`, `aux`, `COM1`, `lpt1.gcc.json`, `dots.gcc.json::$DATA`, `dots:evil`, `C:dots`, a NUL character are all refused; `  dots  ` is trimmed and loads). Test strengthened: the hostile-names test also asserts the message says "not a plain preset file name", because the plan's version passes even with the name rule removed (the `dirname(resolve(target)) !== dir` defence in depth refuses `../secret` with an "Internal error" result). That is two independent layers, and the strengthened test keeps the first one honest. Mutation checks (all restored): (1) removing the `safePresetFileName` condition: the original hostile-names test still passed (masked by the dirname check; with BOTH removed it failed on `../secret`), the strengthened test fails; (2) removing the `isFile` check failed the folder test; (3) removing both size checks failed the huge-file test; (4) removing the `LISTABLE` filter failed the listing test; (5) removing the `MCP_MAX_LISTED_FILES` cut failed the truncation test (201 entries). Symlink assertions are skipped on this machine (EPERM). mcp tests: 82 + 17 = 99.

---

### Task 9: Server assembly and the process entry

**Files:**
- Modify (replace the gate versions): `packages/mcp/src/server.ts`, `src/mcp.ts`
- Create: `packages/mcp/src/main.ts`, `src/stdoutGuard.ts` (added during the task, see "As built"), `src/server.test.ts`

- [ ] **Step 1: Write the failing tests** `packages/mcp/src/server.test.ts` (no process, no SDK transport: only checks that need no running server):

```ts
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { VERSION } from "./version";

const SRC = fileURLToPath(new URL(".", import.meta.url));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return e.name === "testing" ? [] : sourceFiles(p);
    return e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") ? [p] : [];
  });
}

describe("package hygiene", () => {
  it("the version constant equals package.json", () => {
    const pkg = JSON.parse(readFileSync(join(SRC, "..", "package.json"), "utf8")) as { version: string };
    expect(VERSION).toBe(pkg.version);
  });

  it("no source file writes to standard output (it belongs to the protocol): no console.log/info/debug, no process.stdout", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(SRC)) {
      const text = readFileSync(file, "utf8");
      // mcp.ts rebinds console.log on purpose; main.ts prints --help and --version (never while serving)
      if (file.endsWith("mcp.ts") || file.endsWith("main.ts")) continue;
      if (/\bconsole\.(log|info|debug)\b|\bprocess\.stdout\b/.test(text)) offenders.push(file);
    }
    expect(offenders).toEqual([]);
  });

  it("no source file calls process.exit (the entry sets process.exitCode)", () => {
    // mcp.ts has the crash handlers: the one allowed process.exit
    const offenders = sourceFiles(SRC).filter((f) => !f.endsWith("mcp.ts") && /\bprocess\.exit\(/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});
```

The exceptions are named in the tests (`mcp.ts`: rebinds `console.log`, has the crash handlers; `main.ts`: prints help and version, never while serving). The rule while serving is enforced for real by the spawn test in Task 10.

- [ ] **Step 2: Run to see the first test pass and the second pass trivially; this task's real tests are in Task 10 (they need the build).** Then implement.

`packages/mcp/src/server.ts` (replaces the gate version):

```ts
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { buildFormulaGuide } from "./guide";
import type { Config } from "./config";
import { MCP_DEFAULT_WIDTH, MCP_MAX_LISTED_FILES, MCP_MAX_PRESET_CHARS, MCP_MAX_WIDTH } from "./limits";
import { log } from "./log";
import { errorResult, type ToolResult } from "./results";
import { presetSourceShape } from "./source";
import { handleListShipped } from "./tools/list";
import { handleReference, REFERENCE_TOPICS } from "./tools/reference";
import { handleRender } from "./tools/render";
import { handleSave } from "./tools/save";
import { handleListSaved, handleLoad } from "./tools/saved";
import { handleValidate } from "./tools/validate";
import { MAX_SEED, MIN_SEED } from "@gcc/node";
import { VERSION } from "./version";

const INSTRUCTIONS = [
  "Generative Cell Canvas draws a grid of cells (square or hexagonal) where every cell's shape, size, colour and rotation come from short math formulas.",
  "Workflow: get_formula_reference (what formulas may use) or list_shipped_presets with include_json (complete examples), write or adapt a preset, validate_preset, render_preset to look at the result, adjust, then save_preset to keep it.",
  "Earlier work: list_saved_presets shows what is in the preset folder and load_preset returns one saved preset's JSON to continue from (both need the preset folder to be configured).",
  "A preset is JSON; render_preset and validate_preset take it as 'preset' (object or JSON text) or a shipped preset as 'shipped'.",
].join(" ");

/** The shape every handler result must have for the SDK (typed output is checked at run time, so the cast only silences compile-time narrowing). */
const forSdk = (r: ToolResult): never => r as never;

/** Wrap a handler so that nothing it throws reaches the protocol as an opaque error. */
function guarded<A>(name: string, fn: (args: A) => ToolResult | Promise<ToolResult>): (args: A) => Promise<never> {
  return async (args) => {
    try {
      return forSdk(await fn(args));
    } catch (err) {
      log(`tool ${name} failed: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
      return forSdk(errorResult(`Internal error in ${name}: ${err instanceof Error ? err.message : String(err)}`));
    }
  };
}

/**
 * Build one server instance. `serveStdio` calls this factory itself (it wants a factory), and Phase 5c can pass
 * more dependencies (a browser bridge) and register more tools next to these.
 */
export function createServer(config: Config): McpServer {
  const guide = buildFormulaGuide();
  const server = new McpServer({ name: "gcc-canvas", version: VERSION }, { instructions: INSTRUCTIONS });
  const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

  server.registerTool(
    "validate_preset",
    {
      title: "Validate a preset",
      description: `Check a Generative Cell Canvas preset without rendering it: the JSON structure (errors name the field, for example 'grid.cols: must be at least 1') and every formula (syntax, unknown variables or functions, slider names, hex-only variables on a square grid). An invalid preset is reported as data (valid: false) with the list of problems, not as a failed call. Give 'preset' (JSON object or text) or 'shipped'.\n\n${guide}`,
      inputSchema: z.object(presetSourceShape),
      outputSchema: z.object({
        valid: z.boolean(),
        name: z.string().nullable().optional(),
        grid: z.object({ kind: z.string(), cols: z.number(), rows: z.number() }).optional(),
        layers: z.number().optional(),
        sliders: z.number().optional(),
        errors: z.array(z.string()),
        warnings: z.array(z.string()),
      }),
      annotations: { title: "Validate a preset", ...readOnly },
    },
    guarded("validate_preset", handleValidate)
  );

  server.registerTool(
    "render_preset",
    {
      title: "Render a preset to an image",
      description: `Render a preset and return it as a PNG image (width ${MCP_DEFAULT_WIDTH} px by default, at most ${MCP_MAX_WIDTH}; the height follows the grid). Optionally also return the SVG markup as text (svg: true; small grids only). Give 'preset' (JSON object or text) or 'shipped' (see list_shipped_presets). 'seed' replaces the preset's seed for this render only; 'transparent' leaves the background out. Mistakes come back as an error result with the reason (invalid preset, formula error, over a size limit); fix and call again.\n\n${guide}`,
      inputSchema: z.object({
        ...presetSourceShape,
        width: z.number().int().min(1).max(MCP_MAX_WIDTH).optional().describe(`Image width in pixels, 1 to ${MCP_MAX_WIDTH} (default ${MCP_DEFAULT_WIDTH}).`),
        transparent: z.boolean().optional().describe("Leave the background out (alpha 0 where nothing is drawn). Default false."),
        seed: z.number().int().min(MIN_SEED).max(MAX_SEED).optional().describe("Whole number that replaces the preset's seed for this render only (changes noise())."),
        svg: z.boolean().optional().describe("Also return the SVG markup as a text block. Refused (the PNG is still returned) for large grids. Default false."),
      }),
      outputSchema: z.object({
        name: z.string().nullable(),
        width: z.number(),
        height: z.number(),
        bytes: z.number(),
        seed: z.number(),
        transparent: z.boolean(),
        svgIncluded: z.boolean(),
        warnings: z.array(z.string()),
      }),
      annotations: { title: "Render a preset to an image", ...readOnly },
    },
    guarded("render_preset", handleRender)
  );

  server.registerTool(
    "list_shipped_presets",
    {
      title: "List the shipped presets",
      description:
        "List the presets that ship with Generative Cell Canvas (slug, name, grid, number of layers and sliders). The slug or name can be used as 'shipped' in render_preset, validate_preset and save_preset. With include_json: true each entry also carries the complete preset JSON, which is the best example of the format to copy and edit.",
      inputSchema: z.object({ include_json: z.boolean().optional().describe("Include the complete preset JSON of each entry. Default false.") }),
      outputSchema: z.object({
        presets: z.array(
          z.object({
            slug: z.string(),
            name: z.string(),
            grid: z.object({ kind: z.string(), cols: z.number(), rows: z.number() }),
            layers: z.number(),
            sliders: z.number(),
            json: z.string().optional(),
          })
        ),
      }),
      annotations: { title: "List the shipped presets", ...readOnly },
    },
    guarded("list_shipped_presets", handleListShipped)
  );

  server.registerTool(
    "get_formula_reference",
    {
      title: "Formula reference",
      description:
        "The vocabulary of preset formulas, straight from the app: functions, variables, constants, layer properties (with default and range) and shapes. Use it before writing formulas. There are no comparison or logical operators. topic: all (default), functions, variables, constants, properties or shapes.",
      inputSchema: z.object({ topic: z.enum(REFERENCE_TOPICS).optional().describe("Which part of the reference. Default all.") }),
      outputSchema: z.object({
        functions: z.array(z.looseObject({ name: z.string() })).optional(),
        variables: z.array(z.looseObject({ name: z.string() })).optional(),
        constants: z.array(z.looseObject({ name: z.string() })).optional(),
        properties: z.array(z.looseObject({ name: z.string() })).optional(),
        shapes: z.array(z.looseObject({ name: z.string() })).optional(),
      }),
      annotations: { title: "Formula reference", ...readOnly },
    },
    guarded("get_formula_reference", handleReference)
  );

  server.registerTool(
    "save_preset",
    {
      title: "Save a preset to the preset folder",
      description: config.presetDir
        ? `Save a preset as a .gcc.json file in the preset folder (${config.presetDir}), which the web app can import. Give 'preset' or 'shipped'. The file name is made from fileName (or the preset's name) with only letters, digits and . _ - kept; you cannot choose a folder. An existing file is never replaced unless overwrite is true. The preset must be valid (formulas are checked first).`
        : "Save a preset as a .gcc.json file. Saving is currently switched off on this server (no preset folder is configured), so this tool returns an error explaining how the person running the server can enable it (--preset-dir or GCC_PRESET_DIR).",
      inputSchema: z.object({
        ...presetSourceShape,
        fileName: z.string().min(1).max(200).optional().describe("File name without a folder, for example 'dots-v2'. Unsafe characters are replaced; '.gcc.json' is added. Default: from the preset's name."),
        overwrite: z.boolean().optional().describe("Replace an existing file with the same name. Default false."),
      }),
      outputSchema: z.object({
        saved: z.boolean(),
        name: z.string().nullable(),
        fileName: z.string(),
        requestedName: z.string().optional(),
        path: z.string(),
        bytes: z.number(),
        overwritten: z.boolean(),
      }),
      annotations: { title: "Save a preset", readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    },
    guarded("save_preset", (args: Parameters<typeof handleSave>[0]) => handleSave(args, { presetDir: config.presetDir }))
  );

  const folderNote = config.presetDir
    ? `The preset folder is ${config.presetDir}.`
    : "No preset folder is configured on this server, so this tool returns an error explaining how the person running the server can enable it (--preset-dir or GCC_PRESET_DIR).";

  server.registerTool(
    "list_saved_presets",
    {
      title: "List saved presets",
      description: `List the presets saved in the preset folder (the ones save_preset wrote): file name, preset name, grid, number of layers and sliders, size. Not recursive, at most ${MCP_MAX_LISTED_FILES} files, sorted by name. Files that are not valid presets are listed as such. Use a listed file name with load_preset. ${folderNote}`,
      inputSchema: z.object({}),
      outputSchema: z.object({
        folder: z.string(),
        presets: z.array(
          z.object({
            fileName: z.string(),
            bytes: z.number(),
            valid: z.boolean().optional(),
            name: z.string().nullable().optional(),
            grid: z.object({ kind: z.string(), cols: z.number(), rows: z.number() }).optional(),
            layers: z.number().optional(),
            sliders: z.number().optional(),
            error: z.string().optional(),
            note: z.string().optional(),
          })
        ),
        truncated: z.boolean(),
      }),
      annotations: { title: "List saved presets", ...readOnly },
    },
    guarded("list_saved_presets", (args: Record<string, never>) => handleListSaved(args, { presetDir: config.presetDir }))
  );

  server.registerTool(
    "load_preset",
    {
      title: "Load a saved preset",
      description: `Read one saved preset from the preset folder by file name (as shown by list_saved_presets, with or without .gcc.json) and return its JSON, validated, so you can edit it and pass it to render_preset, validate_preset or save_preset. Only plain file names are accepted: anything with a folder, drive letter or special characters is refused. Files over ${MCP_MAX_PRESET_CHARS.toLocaleString("en-US")} characters are refused. ${folderNote}`,
      inputSchema: z.object({ fileName: z.string().min(1).max(200).describe("File name from list_saved_presets, for example 'dots-v2.gcc.json' or 'dots-v2'. No folders.") }),
      outputSchema: z.object({
        fileName: z.string(),
        path: z.string(),
        name: z.string().nullable(),
        bytes: z.number(),
        json: z.string(),
      }),
      annotations: { title: "Load a saved preset", ...readOnly },
    },
    guarded("load_preset", (args: Parameters<typeof handleLoad>[0]) => handleLoad(args, { presetDir: config.presetDir }))
  );

  return server;
}
```

`packages/mcp/src/main.ts`:

```ts
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { parseConfig, USAGE } from "./config";
import { log } from "./log";
import { createServer } from "./server";
import { VERSION } from "./version";

/**
 * Start serving, or print help or a version, or report a bad setting. Returns the exit code to set, or `null`
 * when the server is running (the process then lives until the host closes standard input).
 */
export function main(argv: string[], env: NodeJS.ProcessEnv): number | null {
  const parsed = parseConfig(argv, env);
  switch (parsed.kind) {
    case "help":
      process.stdout.write(USAGE); // not serving: this path never carries protocol messages
      return 0;
    case "version":
      process.stdout.write(`${VERSION}\n`);
      return 0;
    case "error":
      log(`gcc-canvas-mcp: ${parsed.message}`);
      return 2;
    case "run": {
      serveStdio(() => createServer(parsed.config));
      log(`gcc-canvas-mcp ${VERSION} ready on stdio; saving presets is ${parsed.config.presetDir ? `on (${parsed.config.presetDir})` : "off (no --preset-dir or GCC_PRESET_DIR)"}`);
      return null;
    }
  }
}
```

`packages/mcp/src/mcp.ts` (the entry; shebang first):

```ts
#!/usr/bin/env node
// Standard output is the MCP protocol channel: one stray byte breaks the host's parser. A dependency that
// calls console.log would write there, so send those to standard error before anything else is loaded.
console.log = console.info = console.debug = (...args: unknown[]) => console.error(...args);

const { main } = await import("./main");

for (const event of ["uncaughtException", "unhandledRejection"] as const) {
  process.on(event, (err) => {
    process.stderr.write(`gcc-canvas-mcp: ${event}: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`);
    process.exit(1);
  });
}

const code = main(process.argv.slice(2), process.env);
if (code !== null) process.exitCode = code;
```

(`process.exit(1)` in the crash handlers is the one allowed use; the hygiene test skips `mcp.ts` for it.)

- [ ] **Step 3: Build and typecheck.** `pnpm --filter @gcc/mcp build < /dev/null`, `pnpm --filter @gcc/mcp typecheck < /dev/null`. Expected: clean; the Task 1 gate tests in `mcp.spawn.test.ts` now fail (the `ping` tool is gone). That is expected: the next task replaces them. If the build fails because a dynamic `await import("./main")` is not bundled into one file (Rolldown may emit a second chunk), make `mcp.ts` import `main` statically AFTER the console rebinding by moving the rebinding into its own tiny first import: create `src/stdoutGuard.ts` containing the three-line rebinding, and write `import "./stdoutGuard"; import { main } from "./main";` in `mcp.ts` (ES module imports run in order). Record the choice. If `new McpServer(info, { instructions })` is a type error, read the `McpServer` constructor options in `mcp-*.d.mts` and use the option's real name; if there is none, drop `instructions` here and put the workflow sentence in each tool description instead (note it).

- [ ] **Step 4: Typed-output check.** If tsc rejects a `registerTool` call because of `outputSchema` typing, the `forSdk` cast is already on the handler return; if it rejects the `inputSchema` (for example `z.object(presetSourceShape)` mixing optional unions), simplify only the TYPES (never the runtime schema) and record it.

- [ ] **Step 5: Commit** (`git add packages/mcp`): `feat(mcp): register the seven tools and the stdio entry`. (The gate tests are red until Task 10; commit anyway only if `pnpm --filter @gcc/mcp exec vitest run src/server.test.ts` and the handler tests are green, and say so in the message body. Prefer doing Task 10 Step 1 first so the commit is green: replace the gate spawn tests with the real ones in the same commit.)

**As built (Task 9).** `server.ts` and `main.ts` implemented exactly as written; typecheck was clean with the `forSdk`/`guarded` casts, no type simplification needed (Step 4 not triggered). Two deviations: (1) as the plan anticipated, the dynamic `await import("./main")` made Vite emit a second chunk (`dist/assets/main-*.js`) and tsc rejected top-level `await` (TS1375), so the plan's fallback was used: `src/stdoutGuard.ts` holds the console rebinding and `mcp.ts` is `import "./stdoutGuard"; import { main } from "./main";` (still one `dist/mcp.js`, 1,967,584 bytes, shebang on line 1; the guard module runs before all bundled code, but after the external SDK modules have loaded, which is fine because they only matter at call time). The hygiene test therefore exempts `stdoutGuard.ts` and `main.ts` (not `mcp.ts`), and the comment in `mcp.ts` must not contain the text `console.log` (the grep would flag it). (2) `instructions` is accepted by `new McpServer(info, { instructions })` and reaches the client: the Task 9 smoke test asserts `client.getInstructions()` contains "Workflow:" (it failed first against the gate server, which listed only `ping`). To keep this commit green the gate spawn tests were replaced by a two-test smoke file (shebang/bundle, seven tools + instructions); Task 10 replaces that file with the full suite. mcp tests: 94 + 3 (server.test.ts) + 2 = 99.

---

### Task 10: Integration tests over stdio against the built bundle

**Files:**
- Modify: `packages/mcp/src/mcp.spawn.test.ts` (replace the gate tests); the stdout purity test depends on `src/stdoutGuard.ts` (Task 9)

These spawn `node packages/mcp/dist/mcp.js` and talk to it with the SDK client, exactly as a host would. They are the only tests that cover the shebang, the bundling, stdout purity, the SDK's schema validation and output validation, and start-up configuration.

- [ ] **Step 1: Replace the file** `packages/mcp/src/mcp.spawn.test.ts`:

```ts
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { exportSize, renderSceneToSvg, serializePreset } from "@gcc/core";
import { findShippedPreset, listShippedPresets, parsePresetText, readPngHeader } from "@gcc/node";
import { closeTo, decodePng, evaluateDirect, hslToRgb, makePreset, pixelAt } from "@gcc/node/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Connected, connect, makeTempDir, MCP_PATH, rawSession } from "./testing/helpers";
import { VERSION } from "./version";

type Block = { type: string; text?: string; data?: string; mimeType?: string };
const blocks = (r: { content?: unknown }) => (r.content ?? []) as Block[];
const textOf = (r: { content?: unknown }) => blocks(r).filter((b) => b.type === "text").map((b) => b.text).join("\n");
const asObject = (p: ReturnType<typeof makePreset>) => JSON.parse(serializePreset(p)) as Record<string, unknown>;

let running: Connected | undefined;
let temp: string | undefined;
beforeEach(async () => {
  temp = await makeTempDir();
});
afterEach(async () => {
  await running?.close();
  running = undefined;
  if (temp) await rm(temp, { recursive: true, force: true });
});

describe("the built bundle", () => {
  it("is one ESM file with a node shebang; the SDK and the native canvas are not inside it", () => {
    const source = readFileSync(MCP_PATH, "utf8");
    expect(source.startsWith("#!/usr/bin/env node\n")).toBe(true);
    expect(source.lastIndexOf("#!")).toBe(0);
    expect(source).toContain("@modelcontextprotocol/server/stdio");
  });

  it("prints its version and usage and exits 0 without serving", () => {
    const v = spawnSync(process.execPath, [MCP_PATH, "--version"], { encoding: "utf8" });
    expect([v.status, v.stdout]).toEqual([0, `${VERSION}\n`]);
    const h = spawnSync(process.execPath, [MCP_PATH, "--help"], { encoding: "utf8" });
    expect(h.status).toBe(0);
    expect(h.stdout).toContain("--preset-dir");
  });

  it("exits 2 with a message on stderr for a relative preset folder or an unknown option", () => {
    const rel = spawnSync(process.execPath, [MCP_PATH, "--preset-dir", "relative/dir"], { encoding: "utf8" });
    expect(rel.status).toBe(2);
    expect(rel.stdout).toBe("");
    expect(rel.stderr).toContain("absolute");
    const bad = spawnSync(process.execPath, [MCP_PATH, "--bogus"], { encoding: "utf8" });
    expect([bad.status, bad.stdout]).toEqual([2, ""]);
  });
});

describe("standard output carries only protocol messages", () => {
  it("every stdout line of a real session (initialize, list, render, save, an error) is a JSON-RPC message", async () => {
    const s = rawSession({ args: ["--preset-dir", join(temp!, "presets")] });
    try {
      s.send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "raw", version: "0" } } });
      const init = await s.response(1);
      expect(init.result).toBeDefined();
      s.send({ jsonrpc: "2.0", method: "notifications/initialized" });
      s.send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
      s.send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "render_preset", arguments: { shipped: "noise-field", width: 64, svg: true } } });
      s.send({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "render_preset", arguments: { shipped: "no-such-preset" } } });
      s.send({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "save_preset", arguments: { shipped: "noise-field" } } });
      s.send({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "get_formula_reference", arguments: {} } });
      for (const id of [2, 3, 4, 5, 6]) await s.response(id);
      expect(s.lines().length).toBeGreaterThanOrEqual(6);
      for (const line of s.lines()) {
        const message = JSON.parse(line) as { jsonrpc?: string }; // throws (test fails) on any non-JSON line
        expect(message.jsonrpc, line.slice(0, 80)).toBe("2.0");
      }
      expect(s.stderr()).toContain("ready on stdio");
    } finally {
      expect(await s.end()).toBe(0); // closing stdin ends the server by itself
    }
  });
});

describe("tools over stdio", () => {
  it("lists exactly the seven tools, each with a description, schema descriptions and annotations", async () => {
    running = await connect();
    const { tools } = await running.client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      "get_formula_reference", "list_saved_presets", "list_shipped_presets", "load_preset", "render_preset", "save_preset", "validate_preset",
    ]);
    for (const name of ["list_saved_presets", "load_preset"]) {
      expect(tools.find((t) => t.name === name)!.annotations, name).toMatchObject({ readOnlyHint: true });
    }
    expect(tools.find((t) => t.name === "save_preset")!.annotations).toMatchObject({ destructiveHint: true });
    for (const t of tools) {
      expect(t.description?.length, t.name).toBeGreaterThan(40);
      expect(t.annotations, t.name).toBeDefined();
    }
    const render = tools.find((t) => t.name === "render_preset")!;
    const props = (render.inputSchema as { properties: Record<string, { description?: string }> }).properties;
    for (const name of ["preset", "shipped", "width", "transparent", "seed", "svg"]) expect(props[name]?.description, name).toBeTruthy();
    expect(render.description).toMatch(/no comparison/i);
    expect(render.description).toContain("smoothstep");
    expect(tools.find((t) => t.name === "render_preset")!.annotations).toMatchObject({ readOnlyHint: true });
    expect(tools.find((t) => t.name === "save_preset")!.annotations).toMatchObject({ readOnlyHint: false });
  });

  it("renders a shipped preset: image block, summary, structured content; the PNG matches the library", async () => {
    running = await connect();
    const r = await running.client.callTool({ name: "render_preset", arguments: { shipped: "honeycomb-flat", width: 160 } });
    expect(r.isError).toBeFalsy();
    const b = blocks(r);
    expect(b[0]).toMatchObject({ type: "image", mimeType: "image/png" });
    const bytes = Buffer.from(b[0].data!, "base64");
    const info = findShippedPreset("honeycomb-flat")!;
    const { grid } = evaluateDirect(info.preset);
    const size = exportSize(grid, 160);
    expect(readPngHeader(bytes)).toMatchObject({ width: size.width, height: size.height });
    const image = await decodePng(bytes);
    const bg = hslToRgb(info.preset.background.hue, info.preset.background.saturation, info.preset.background.lightness);
    expect(closeTo(pixelAt(image, 0, 0), [...bg, 255], 3)).toBe(true);
    expect(b[1].type).toBe("text");
    expect(r.structuredContent).toMatchObject({ width: size.width, height: size.height, svgIncluded: false });
  });

  it("returns the SVG as text equal to core's writer, and is deterministic across calls", async () => {
    running = await connect();
    const preset = makePreset({ name: "Dot" });
    const args = { preset: asObject(preset), width: 64, svg: true };
    const a = await running.client.callTool({ name: "render_preset", arguments: args });
    const b = await running.client.callTool({ name: "render_preset", arguments: args });
    const { grid, scene } = evaluateDirect(preset);
    expect(blocks(a)[2].text).toBe(renderSceneToSvg(grid, scene, { width: 64, transparent: false, title: "Dot" }));
    expect(blocks(a)[0].data).toBe(blocks(b)[0].data);
  });

  it("answers request problems with isError results, not protocol errors", async () => {
    running = await connect();
    const cases: Array<[string, Record<string, unknown>, RegExp]> = [
      ["render_preset", {}, /give a preset/],
      ["render_preset", { shipped: "nope" }, /no shipped preset named 'nope'/],
      ["render_preset", { shipped: "noise-field", width: 5000 }, /width/i], // the SDK's own input validation
      ["render_preset", { shipped: "noise-field", width: "wide" }, /width/i],
      ["render_preset", { preset: { version: 1, grid: { kind: "square", cols: 0, rows: 1 } } }, /grid\.cols/],
      ["validate_preset", { shipped: "noise-field", preset: "{}" }, /not both/],
      ["get_formula_reference", { topic: "nonsense" }, /topic/i],
    ];
    for (const [name, args, pattern] of cases) {
      const r = await running.client.callTool({ name, arguments: args });
      expect(r.isError, `${name} ${JSON.stringify(args)}`).toBe(true);
      expect(textOf(r), name).toMatch(pattern);
    }
  });

  it("refuses over-limit work with a clear isError result", async () => {
    running = await connect();
    const big = makePreset({ grid: { kind: "square", cols: 600, rows: 600 } }); // 360,000 cell-layers
    const r = await running.client.callTool({ name: "render_preset", arguments: { preset: asObject(big), width: 100 } });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toContain("Too much work");
  });

  it("validate_preset: valid, and invalid as data", async () => {
    running = await connect();
    const ok = await running.client.callTool({ name: "validate_preset", arguments: { shipped: "noise-field" } });
    expect(ok.isError).toBeFalsy();
    expect(ok.structuredContent).toMatchObject({ valid: true, errors: [] });
    const bad = await running.client.callTool({
      name: "validate_preset",
      arguments: { preset: asObject(makePreset({ layers: [{ shape: "circle", formulas: { size: "a < b" } }] })) },
    });
    expect(bad.isError).toBeFalsy();
    expect(bad.structuredContent).toMatchObject({ valid: false });
    expect(textOf(bad)).toContain("layer 1, size");
  });

  it("list_shipped_presets and get_formula_reference", async () => {
    running = await connect();
    const list = await running.client.callTool({ name: "list_shipped_presets", arguments: { include_json: true } });
    const presets = (list.structuredContent as { presets: Array<{ slug: string; json: string }> }).presets;
    expect(presets.map((p) => p.slug)).toEqual(listShippedPresets().map((p) => p.slug));
    for (const p of presets) expect(parsePresetText(p.json).ok).toBe(true);
    const ref = await running.client.callTool({ name: "get_formula_reference", arguments: { topic: "functions" } });
    expect(Object.keys(ref.structuredContent as object)).toEqual(["functions"]);
    expect(textOf(ref)).toContain("smoothstep");
  });
});

describe("save_preset over stdio", () => {
  it("is off by default: an error explaining how to turn it on, and the tool description says so", async () => {
    running = await connect();
    const { tools } = await running.client.listTools();
    expect(tools.find((t) => t.name === "save_preset")!.description).toContain("switched off");
    const r = await running.client.callTool({ name: "save_preset", arguments: { shipped: "noise-field" } });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toContain("--preset-dir");
    expect(running.stderr()).toContain("off");
  });

  it("saves into --preset-dir, never overwrites without overwrite: true, and stays inside the folder", async () => {
    const dir = join(temp!, "presets");
    running = await connect({ args: ["--preset-dir", dir] });
    const preset = makePreset({ name: "Saved one" });
    const saved = await running.client.callTool({ name: "save_preset", arguments: { preset: asObject(preset) } });
    expect(saved.isError).toBeFalsy();
    expect(await readdir(dir)).toEqual(["Saved-one.gcc.json"]);
    expect(await readFile(join(dir, "Saved-one.gcc.json"), "utf8")).toBe(serializePreset(preset));
    expect(saved.structuredContent).toMatchObject({ saved: true, path: join(dir, "Saved-one.gcc.json") });

    const again = await running.client.callTool({ name: "save_preset", arguments: { preset: asObject(preset) } });
    expect(again.isError).toBe(true);
    const replaced = await running.client.callTool({ name: "save_preset", arguments: { preset: asObject(preset), overwrite: true } });
    expect(replaced.isError).toBeFalsy();

    const evil = await running.client.callTool({ name: "save_preset", arguments: { preset: asObject(preset), fileName: "../../escape" } });
    expect(evil.isError).toBeFalsy();
    expect((await readdir(temp!)).sort()).toEqual(["presets"]);
    expect((await readdir(dir)).sort()).toEqual(["Saved-one.gcc.json", "escape.gcc.json"]);
  });

  it("reads the folder from GCC_PRESET_DIR, and the argument wins over it", async () => {
    const fromEnv = join(temp!, "env");
    const fromArg = join(temp!, "arg");
    running = await connect({ env: { GCC_PRESET_DIR: fromEnv } });
    await running.client.callTool({ name: "save_preset", arguments: { shipped: "noise-field" } });
    expect(await readdir(fromEnv)).toHaveLength(1);
    await running.close();
    running = await connect({ args: ["--preset-dir", fromArg], env: { GCC_PRESET_DIR: fromEnv } });
    await running.client.callTool({ name: "save_preset", arguments: { shipped: "hexagon-rings" } });
    expect(await readdir(fromArg)).toHaveLength(1);
    expect(await readdir(fromEnv)).toHaveLength(1);
  });
});

describe("list_saved_presets and load_preset over stdio", () => {
  it("are errors with instructions when no folder is configured", async () => {
    running = await connect();
    for (const [name, args] of [["list_saved_presets", {}], ["load_preset", { fileName: "x" }]] as const) {
      const r = await running.client.callTool({ name, arguments: args });
      expect(r.isError, name).toBe(true);
      expect(textOf(r), name).toContain("--preset-dir");
    }
    const { tools } = await running.client.listTools();
    expect(tools.find((t) => t.name === "load_preset")!.description).toContain("No preset folder is configured");
  });

  it("round-trips: save, list, load, edit and render the loaded JSON", async () => {
    const dir = join(temp!, "presets");
    running = await connect({ args: ["--preset-dir", dir] });
    const preset = makePreset({ name: "Round trip", grid: { kind: "hex-flat", cols: 3, rows: 2 } });
    await running.client.callTool({ name: "save_preset", arguments: { preset: asObject(preset) } });

    const listed = await running.client.callTool({ name: "list_saved_presets", arguments: {} });
    expect(listed.isError).toBeFalsy();
    const entries = (listed.structuredContent as { presets: Array<{ fileName: string; name: string; valid: boolean; grid: { kind: string } }> }).presets;
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ fileName: "Round-trip.gcc.json", name: "Round trip", valid: true, grid: { kind: "hex-flat" } });

    const loaded = await running.client.callTool({ name: "load_preset", arguments: { fileName: entries[0].fileName } });
    expect(loaded.isError).toBeFalsy();
    const json = (loaded.structuredContent as { json: string }).json;
    expect(json).toBe(serializePreset(preset));
    expect(textOf(loaded)).toContain(json);

    const rendered = await running.client.callTool({ name: "render_preset", arguments: { preset: json, width: 64 } });
    expect(rendered.isError).toBeFalsy();
    expect(blocks(rendered)[0].type).toBe("image");
  });

  it("load_preset cannot be made to read outside the folder", async () => {
    const dir = join(temp!, "presets");
    await writeFile(join(temp!, "secret.gcc.json"), serializePreset(makePreset({ name: "SECRET" })));
    running = await connect({ args: ["--preset-dir", dir] });
    await running.client.callTool({ name: "save_preset", arguments: { shipped: "noise-field" } }); // creates the folder
    for (const fileName of ["../secret", "..\\secret.gcc.json", join(temp!, "secret.gcc.json"), "a/../../secret"]) {
      const r = await running.client.callTool({ name: "load_preset", arguments: { fileName } });
      expect(r.isError, fileName).toBe(true);
      expect(JSON.stringify(r), fileName).not.toContain("SECRET");
    }
  });
});

describe("the server process", () => {
  it("works from another working directory and ends when the host closes the connection", async () => {
    running = await connect({ cwd: resolve(temp!) });
    const r = await running.client.callTool({ name: "get_formula_reference", arguments: { topic: "shapes" } });
    expect(r.isError).toBeFalsy();
  });
});
```

- [ ] **Step 2: Run.** `pnpm --filter @gcc/mcp test < /dev/null`. Expected: everything passes (unit tests of Tasks 2 to 8, plus these). This is verification of product code that already exists; failures are real defects (fix with a failing in-process test first where possible, commit as `fix(mcp): ...`, note it). Things to expect and settle: (a) for the SDK's own input validation text (`width: 5000`) the message wording is the SDK's: if `/width/i` does not match, print the text and fix the TEST pattern. (b) the raw session's `protocolVersion`: if the server answers the `initialize` with an error because `2025-11-25` is not accepted by `serveStdio`, print the response, use the version it names, and record it. (c) `expect(await s.end()).toBe(0)` assumes a clean exit when stdin closes; if the process stays alive (a handle keeps it open), find the handle (the docs say to release keep-alives in `server.server.onclose`) and fix the product, not the test. (d) The `list_shipped_presets` `json` strings and `serializePreset` output must be `parsePresetText`-able: they are the shipped, already-valid presets.

- [ ] **Step 3: Mutation checks** (record each result): (0) in `server.ts` pass `presetDir: undefined` to the `load_preset` registration: the round-trip test must fail; restore. (1) add `console.log("oops")` to the top of `handleListShipped` in `list.ts`, rebuild is automatic in the global setup: the stdout-purity test must STILL pass because `mcp.ts` rebinds `console.log` to stderr; then also add `process.stdout.write("oops\n")` there and see the purity test fail (and the hygiene test in `server.test.ts` fail); remove both. This proves both layers of the defence work and that the test can fail. (2) In `server.ts` change the `save_preset` registration to pass `presetDir: undefined`: the save tests must fail; restore. (3) In `render.ts` remove the `maxCellLayers` option: the "over-limit work" spawn test must fail (600 x 600 would render in about 5 s and succeed); restore.

- [ ] **Step 4: Whole-repo run.** `pnpm test < /dev/null` and `pnpm typecheck < /dev/null`. Expected: core 325, node 64, web 377, cli 76 unchanged; record the mcp count. (The CLI and MCP global setups build into different `dist` folders, so running them in parallel is safe.)

- [ ] **Step 5: Commit** (`git add packages/mcp`): `test(mcp): integration tests over stdio against the built bundle`.

**As built (Task 10).** The plan's file ran green on the first try (18 tests; no SDK wording, protocol version `2025-11-25` or exit-code surprises: `serveStdio` accepted it, `/width/i` matched the SDK's input-validation text, the raw session exited 0 when stdin closed). One test change: the plan's raw session never called `list_shipped_presets`, so the plan's mutation target (`handleListShipped`) would not have been exercised; the raw session now also calls it (id 7, at least 7 stdout lines). Mutation checks (all restored): (0) `load_preset` with `presetDir: undefined` failed the round-trip test; (2) `save_preset` with `presetDir: undefined` failed 3 (save, env/arg, round-trip); (3) removing `maxCellLayers` from the PNG options failed "refuses over-limit work" (that render ran 3.3 s and succeeded); (1a) `console.log("oops")` in `handleListShipped` left the stdout-purity spawn test GREEN (the guard sends it to stderr) and failed only the hygiene test in `server.test.ts`; (1b) `process.stdout.write` there failed BOTH the purity spawn test and the hygiene test; (1c) additionally, removing the `import "./stdoutGuard"` line with the `console.log` still in place failed both too, so the guard is what keeps the purity test green in 1a. mcp: 99 - 2 smoke + 18 = 115 tests; whole repo: core 325, node 64, web 377, cli 76, mcp 115, typecheck clean in all five. No `mcp.js` node process remained after the full run (checked with `Get-CimInstance Win32_Process`). Every test that connects closes its client in `afterEach` (the SDK transport ends the child); the raw session ends by closing stdin and asserts exit code 0.

---

### Task 11: Real-server verification on this Windows machine

No new code is expected. If something is wrong, fix it in the relevant module with a failing test first, commit as `fix(mcp): ...`, and add an "As built" note. Use the scratch directory `T=C:\Users\mgiesman\scratch-gcc-mcp` (`/c/Users/mgiesman/scratch-gcc-mcp` in Git Bash; outside the repo). Write files there with the Write tool or `node -e`, never with heredocs; pass Windows paths to Node. Start every command with the PATH export and `cd`. Run every command for real; record exit codes, sizes and timings.

Setup: `pnpm --filter @gcc/mcp build < /dev/null`; record `dist/mcp.js` size. `mkdir -p /c/Users/mgiesman/scratch-gcc-mcp`.

- [ ] **Step 1: A scripted JSON-RPC session, output looked at.** Write `T\session.mjs` with the Write tool: it spawns `node C:\Users\mgiesman\Documents\Projects\generative-cell-canvas\packages\mcp\dist\mcp.js --preset-dir C:\Users\mgiesman\scratch-gcc-mcp\presets`, sends `initialize` (protocolVersion `2025-11-25`), `notifications/initialized`, `tools/list`, and `tools/call` for: `get_formula_reference` (topic `functions`), `list_shipped_presets`, `validate_preset` (a hand-written preset with a typo'd formula), `render_preset` for each of the four shipped presets at 800 px (write each returned image block's base64 to `T\<slug>.png`) and once with `svg: true` (write the third block to `T\<slug>.svg`), `render_preset` with `transparent: true`, `save_preset` twice (second must fail), then closes stdin; it prints for each response the id, `isError`, the text blocks (truncated to 300 characters), the image byte length, and every stdout line's first 60 characters; it asserts every stdout line parses as JSON and prints the process exit code. LOOK at each written PNG with the Read tool: the four must look like the app's canvas at seed 1 (compare with the 5a findings: hexagon rings, flat and pointy honeycombs, noise field with blue and magenta circles). Rasterise one SVG as in the 5a plan Task 13 Step 4 (Skia `loadImage`) and look at it. Record all of it.

- [ ] **Step 2: Limits and timings (confirm or correct the provisional numbers in `limits.ts`).** With a second small script (or the same file with arguments), call `render_preset` and record wall time, the PNG byte size and the server's maximum RSS (run the server with `node --import file:///C:/Users/mgiesman/scratch-gcc-mcp/rss.mjs ...`, where `rss.mjs` is `process.on("exit", () => console.error("maxRSS_MB=" + Math.round(process.resourceUsage().maxRSS / 1024)));`): (a) each shipped preset at `width: 1600` (the cap); (b) a noisy 100 x 100 preset (the one in `render.test.ts`) at 1600 and its PNG size against `MCP_MAX_PNG_BYTES`; (c) a square grid of exactly 250,000 cell-layers (500 x 500, one layer) at width 800: seconds and RSS (expected 2 to 3 s, about 220 MB); (d) 250,001 cell-layers: refused, no render; (e) a 100 x 100 preset with `svg: true`: size of the SVG block; (f) a 100 x 101 preset with `svg: true`: PNG returned, SVG refused with the warning; (g) the cap for the tall grid (1 x 60 at 1600). Also record the size of the JSON-RPC line for the 1600 px noisy render (that is the largest message the host receives). Decide from the data: keep the constants if every case stays under about 3 s and the biggest reply under about 4 MB; otherwise lower them in `limits.ts` (test first: the tests above import the constants, so most adapt automatically; add a pin test that asserts the final numbers) in a separate `fix(mcp)` commit and say so. If (b) crosses 2,000,000 bytes, replace the tolerant "byte limit" test in `render.test.ts` with a hard assertion on that preset.

- [ ] **Step 3: Failure and edge behaviour, one call each, with the text recorded:** `render_preset` with a preset passed as a JSON STRING (not an object); a string that is not JSON; `preset` AND `shipped`; an empty object; a formula using a comparison (`size: "x > 3"`: record the exact message and check it helps); a hex-only variable (`q`) on a square grid; a slider-name typo; `seed: 1.5`; `seed: 3000000000`; `fileName` with `..\\..\\x`, with a Unicode name, with 500 characters; `save_preset` into a folder whose parent is a file; `list_saved_presets` on a folder holding a valid preset, a hand-broken file, a 150 KB file and a subfolder (record the listing text), `load_preset` with `../x`, an absolute path, a name with a space, a name for a file placed by hand with a space in it (refused, with the explanation), and one for a valid saved file (record the reply size); `save_preset` while the destination file is open in another program (if practical); the server started with `--preset-dir relative` (exit 2) and with an unwritable folder (record the first save's error). Kill the server in the middle of a render (`kill`) and confirm no partial file in the preset folder (saves are atomic; renders write no files).

- [ ] **Step 4: Process behaviour.** Start-up time: `time node dist/mcp.js --version` and the time from spawn to the `initialize` response in the session script (expected well under 1 s; the SDK adds start-up cost over the CLI's 0.4 s; record it). Close stdin: the process exits by itself (exit code recorded). Send a malformed line (not JSON) in the raw session: record what the server writes to stdout and stderr (stdout must still contain only protocol messages). Run two `render_preset` calls back to back without waiting: both answered, in order (rendering is synchronous; record that a second request waits).

- [ ] **Step 5: Register it in Claude Code, if feasible.** Check `claude --version` and `claude mcp --help` in the shell. If the `claude` CLI is available, do NOT change the user's persistent configuration. Instead write `T\mcp.json` (Write tool): `{"mcpServers":{"gcc-canvas":{"command":"C:\\Users\\mgiesman\\AppData\\Local\\nvm\\v22.22.3\\node.exe","args":["C:\\Users\\mgiesman\\Documents\\Projects\\generative-cell-canvas\\packages\\mcp\\dist\\mcp.js","--preset-dir","C:\\Users\\mgiesman\\scratch-gcc-mcp\\presets"]}}}` and run a one-shot session that loads only this file: `claude -p "Use the gcc-canvas MCP server: list its tools, then render the shipped preset honeycomb-flat at width 400 and describe the image in one sentence." --mcp-config C:\Users\mgiesman\scratch-gcc-mcp\mcp.json --strict-mcp-config --allowedTools "mcp__gcc-canvas__*"` (the flag names are from memory: check `claude --help` and adapt; if the command would need an interactive permission prompt or an account that is not available, stop and record that). Success is the model's reply naming the tools and describing a honeycomb of hexagons. This step costs model tokens: if the controller or user has not allowed it, skip it and record "not run" with the reason; the scripted session in Step 1 is the required verification. Record also `claude mcp list`-style health output if it can be run without changing configuration.

- [ ] **Step 6: Record and clean up.** Write all numbers, messages and what the images looked like into a list for Task 12's findings. Delete `T` (`rm -rf /c/Users/mgiesman/scratch-gcc-mcp`). `git status --short` must be empty (a fix commit, if any, is already made).

**As built / measured (Task 11).** Run for real on this Windows machine (Node 22.22.3), scripted raw JSON-RPC sessions and one SDK-client session (client 2.4.0, imported from outside the repo), all from `C:\Users\mgiesman\scratch-gcc-mcp` (deleted afterwards; no mcp.js process left; repo clean). One fix commit (`c29a35e`): `MCP_MAX_PIXELS` 2,560,000 to 3,000,000. Everything else in `limits.ts` is confirmed unchanged.

- **Bundle and start-up.** `dist/mcp.js` 1,967.58 kB (gzip 427.17 kB). `--version` 440 to 520 ms wall (mostly Node start); spawn to `initialize` response 470 to 550 ms (3 runs, 554 ms with the RSS hook); SDK client `connect` 533 ms. Stdin closed gives exit code 0 in 16 to 23 ms. `initialize` accepts protocolVersion `2025-11-25` and answers `2025-11-25`; server info `gcc-canvas` 0.1.0; instructions 693 chars. `tools/list`: 7 tools, 14,208 bytes, 5,310 description characters in all (render_preset 1,784, validate_preset 1,703, the others 299 to 446).
- **Session (Step 1), all as expected.** Replies: `get_formula_reference functions` 5 ms; `list_shipped_presets` slugs `hexagon-rings, honeycomb-flat, honeycomb-pointy, noise-field`; validate with a typo `sinn` gave `layer 1, size: Unknown function 'sinn' (chars 6-10)` plus the hint. Renders at 800 px: hexagon-rings 372,808 B PNG in 119 ms (first call), honeycomb-flat 800 x 820 476,794 B, honeycomb-pointy 800 x 602 359,495 B, noise-field 222,748 B (37 to 52 ms). SVG of hexagon-rings: 171,737 characters, reply 678,490 bytes. Transparent honeycomb-flat at 400: 227 KB. save then save again: second is `isError` with the "already exists" sentence. 15 stdout lines, all JSON-RPC, stderr only the ready line. Looked at all four PNGs with the Read tool: hexagon rings (20 x 20, outlined hexagons with concentric rings, hue sweep), flat and pointy honeycombs (coloured hexagons with outlines and inner circles), noise field (24 x 24 dots, blue and magenta, background near black); they match the 5a descriptions. The SVG rasterised with Skia `loadImage` (800 x 800) looks the same as the PNG; the transparent PNG shows the cells on the viewer background. The SDK client session (connect, listTools, callTool render/validate, an over-width call giving `isError` with `Input validation error: ... width: Too big: expected number to be <=1600`, close in 16 ms) matched.
- **Limits and timings (Step 2).** Each case in its own server process; RSS is the process maximum. (a) Shipped presets at 1600: hexagon-rings 1600 x 1600 799,172 B PNG, 203 ms, 141 MB, reply 1.07 MB; honeycomb-pointy 1600 x 1204 756,216 B, 175 ms; noise-field 464,446 B, 172 ms; **honeycomb-flat 1600 x 1640 = 2,624,000 px was REFUSED by the old 2,560,000 pixel limit** (a shipped preset at the advertised maximum width), hence the fix; now 980,888 B, 196 ms, 142 MB, reply 1.31 MB. A flat hex grid 100 x 100 at 1600 is 1600 x 1851 = 2,961,600 px, also under 3,000,000. (b) noisy 100 x 100 square at 1600: PNG 2,520,827 B, refused by the byte limit after 372 ms (hard test now); at 800 it is 1,055,899 B, 266 ms, reply 1.4 MB. Noisy hex-flat 100 x 100 at 1600: 2,365,583 B, refused. (c) 500 x 500 x 1 layer (250,000 cell-layers) at 800: 2,014 ms, 267 MB RSS, PNG 15,599 B (matches the plan's 2 to 3 s and about 220 MB, a little more RSS); the same grid with the noisy layer at 800: 2,469 ms, 285 MB, PNG 2,029,764 B, so refused by the byte limit AFTER rendering (a wasted 2.5 s, but bounded); at 1600: 2,797 ms, 307 MB, PNG 7,326,740 B, refused. (d) 501 x 500 (250,500 cell-layers): refused in 11 ms with `Too much work: ... the limit is 250,000`. (e) 100 x 100 x 1 layer with `svg: true`: 507,690 SVG characters, reply 625,607 B, 228 ms; noisy 100 x 100 with svg at 800: reply 2,005,971 B; at 1000, 1100, 1200, 1300 px replies were 2.49, 2.94, 3.01 and **3.28 MB** (PNG 1.97 MB plus 563,096 SVG characters): the largest reply that can be produced, under the 4 MB guideline. (f) 100 x 101 with svg: PNG returned (20,823 B), SVG refused with the warning `The SVG was not included: Too much work: 10,100 cell-layers ... the limit is 10,000`. (g) a 1 x 60 grid at 1600 (and at 800): refused in 11 ms with the pixel limit sentence (1,600 x 96,000). For the SVG limits with real polygon presets (about 9,940 cell-layers at 70 columns, width 1000): hexagon-rings 2,256,919 chars and honeycomb-pointy 1,750,524 chars are refused by the 1,000,000 character limit (PNG still returned, warning says so; RSS up to 258 MB); noise-field (circles) 602,210 chars is returned. So for polygon layers the character limit, not the 10,000 cell-layer limit, is what binds (about 4,600 cell-layers of hexagon-rings); both kept. Verdict: every accepted case stays under 3 s (worst 2.8 s for a refused one) and the biggest accepted reply is 3.28 MB, so the other constants stay: default 800, max width 1600, PNG 2,000,000 B, PNG cell-layers 250,000, SVG cell-layers 10,000, SVG characters 1,000,000, preset text 1,000,000. The tolerant byte-limit test is now a hard assertion, a new test renders every shipped preset at the maximum width, and `limits.test.ts` pins all the final numbers. mcp tests: 117.
- **Edge behaviour (Step 3), exact texts.** Preset as a JSON string: works. Not JSON: `Invalid input: not valid JSON: Unexpected token 'h', "this is not json {" is not valid JSON` plus the `list_shipped_presets` hint. Both `preset` and `shipped`: `give either 'preset' or 'shipped', not both`. Neither: `give a preset: either 'preset' (the preset JSON) or 'shipped' (...)`. `{}`: `Missing 'version' (this app writes version 1)`. `size: "x > 3"`: `A formula could not be evaluated: layer 1, size: Unsupported operator '>' (chars 0-5)` plus the hint to `get_formula_reference` (helpful; the tool description also states there are no comparison operators). `q` on a square grid: `Unknown variable 'q' (chars 0-1)`; slider typo `sldr1`: `Unknown variable 'sldr1'`. `seed: 1.5`: `Input validation error: ... seed: Invalid input: expected int, received number`; `seed: 3000000000`: `Too big: expected number to be <=2147483647`; width 1601: `Too big: expected number to be <=1600`; unknown shipped: lists the four slugs. `save_preset` fileName `..\..\x` became `x.gcc.json` inside the folder; `Zażółć gęślą jaźń ☃ 日本語` became `Zazo-c-gesla-jazn.gcc.json`; 500 characters refused by the schema (`<=200`), 150 characters cut to 60; `nul` became `preset-nul.gcc.json`; `a:stream` became `a-stream.gcc.json`; `Good-One` versus existing `good-one.gcc.json` reported "already exists" (case-insensitive file system caught); `fileName: subfolder` with overwrite became `subfolder.gcc.json` (the folder was untouched); overwrite true replaced the file ("replaced the existing file"). Folder whose parent is a file: save gives `cannot use the preset folder '...': a part of the path is not a directory`; list gives "does not exist yet: nothing has been saved" (not an error, slightly less precise than save). Unwritable folder (icacls deny write): `Could not read or write a file: cannot write 'P.gcc.json': permission denied`, folder stayed empty. Overwrite while another handle is open on the target: `cannot write 'good-one.gcc.json': permission denied` (the rename onto an open file fails on Windows; the old file stayed; no dot-file left; the message could say the file may be open in another program, a follow-up). `list_saved_presets` with a valid preset, a broken file, a 150,260-byte file and a subfolder: the subfolder is not listed; `big.gcc.json: 150,260 bytes, larger than 100,000 bytes, so not opened here; use load_preset to read it`; `broken.json: not a valid preset (not valid JSON: Expected double-quoted property name in JSON at position 27 ...)`; hand-placed `hand made.gcc.json` not listed. `load_preset`: `../x` and an absolute path and `hand made` (also `hand made.gcc.json`) refused with `'<name>' is not a plain preset file name (save_preset would turn it into 'x.gcc.json'). Use a name from list_saved_presets; ...`; a missing name: `No saved preset named 'missing' in the preset folder. Use list_saved_presets ...`; broken: `Invalid input: broken.json: not valid JSON: ...`; the 150 KB file loads (1,264 B reply, the padding is dropped by normalisation); a normal saved file replies 1,276 bytes. Startup variants: `--preset-dir relative\x` and `GCC_PRESET_DIR=rel` exit 2 with `must be an absolute path (got '...'); a relative path would depend on the host's working directory`; `--bogus` exit 2 `Unknown option '--bogus' (try --help)`; `--help` exit 0; no folder configured: save and list/load give the "enable it by starting it with --preset-dir ..." sentence and stderr says `saving presets is off`. Killing the server (SIGKILL) 700 ms into a 500 x 500 noisy render: exit by signal, nothing on stdout, preset folder unchanged, no dot-files.
- **Process behaviour (Step 4).** Three bare JSON lines (`this is not json`, a truncated object) are silently ignored: nothing on stdout, nothing on stderr; a following request is still answered; an unknown method gets `-32601 Method not found`; stdout contained 3 lines, all JSON-RPC. Back to back requests (a 300 x 300 noisy render at 400 px, a small render, then `tools/list`): `tools/list` was answered after 107 ms, BEFORE the long render, so the event loop is free while the PNG is being encoded (evaluation is the synchronous part); both renders were answered at 1,036 ms; replies are matched by id and not guaranteed to be in request order (stdout order was 13, 11, 12), which JSON-RPC allows.
- **Step 5 (Claude Code): not run.** `claude --version` is 2.1.337, but this machine's shell is itself inside a Claude Code session (`CLAUDE_CODE_CHILD_SESSION=1`, Bedrock, an inherited `BUN_INSPECT=ws://127.0.0.1:9224/`), and `claude mcp --help` crashes with `Failed to start inspector ... port 9224 in use`; a nested `claude -p` would need that environment altered and could touch the session's credentials, so it was skipped as the plan allows. The README's registration commands are therefore untested (label them so, or have the user run them once from a normal terminal); the SDK-client session and the raw sessions are the verification.

---

### Task 12: Docs, final review, finish the branch

- [ ] **Step 1: Run everything.** `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm install --frozen-lockfile < /dev/null`, `pnpm test < /dev/null`, `pnpm typecheck < /dev/null`, `pnpm --filter @gcc/web build < /dev/null` (the JS size line must equal 1,354.20 kB because no web file changed; then delete `packages/web/dist`), `pnpm --filter @gcc/cli build < /dev/null` and `pnpm --filter @gcc/mcp build < /dev/null` (record both bundle sizes); `git status --short` empty. Record the final counts: core exactly 325, node exactly 64, web exactly 377, cli exactly 76, plus the new mcp count.

- [ ] **Step 2: Write `packages/mcp/README.md`** with: what it is and the seven tools (one line each, with the argument names); install and run in the workspace (`pnpm install`, `pnpm --filter @gcc/mcp build`, `node packages/mcp/dist/mcp.js`, the root script `pnpm gcc-mcp` for plain arguments); **how to register it in Claude Code**:

```
claude mcp add gcc-canvas --scope user -e GCC_PRESET_DIR=C:\Users\<you>\gcc-presets -- C:\Users\<you>\AppData\Local\nvm\v22.22.3\node.exe C:\Users\<you>\Documents\Projects\generative-cell-canvas\packages\mcp\dist\mcp.js
```

and the project-scoped `.mcp.json` equivalent:

```json
{
  "mcpServers": {
    "gcc-canvas": {
      "command": "C:\\Users\\<you>\\AppData\\Local\\nvm\\v22.22.3\\node.exe",
      "args": [
        "C:\\Users\\<you>\\Documents\\Projects\\generative-cell-canvas\\packages\\mcp\\dist\\mcp.js",
        "--preset-dir",
        "C:\\Users\\<you>\\gcc-presets"
      ]
    }
  }
}
```

(use the verified forms from Task 11 Step 5; explain why the absolute path to `node.exe` is recommended: the host's `PATH` may not contain the Node 22 that nvm selects, and the server needs Node 22.12+; tell the reader to rebuild after pulling, `claude mcp list` / `/mcp` to check it is connected, and that a changed `dist` needs a reconnect); the configuration table (`--preset-dir`, `GCC_PRESET_DIR`, which wins, absolute only, created on first save, unset means saving refused); the tool reference with the real example calls and replies from Task 11; the limits table (the final numbers from `limits.ts` and why); the save rules (file-name sanitising, no overwrite by default, atomic overwrite, only regular files, size limit) with examples of what `../../x` becomes; the list and load rules (not recursive, 200 files, load refuses names that are not plain safe names, so hand-placed files with other names are neither listed nor loadable) and the round trip example; the stdout rule (protocol only; logs on stderr) for people debugging with a terminal; the error mapping table (kind to heading and example); how the tests work (global-setup build, unit tests on handlers, spawn tests with the SDK client, mutation checks that were run); known limits (rendering blocks the event loop for up to a few seconds, no cancellation, no progress, Skia output is machine-specific, no resources or prompts, no live browser link yet).

- [ ] **Step 3: Update the design doc** `docs/plans/2026-12-02-generative-cell-canvas-design.md`.
  - Phases list: change the `5b. (NEXT) ...` line to `5b. (DONE <date>, branch phase-5b-mcp; see "Phase 5b decisions (MCP)" and "Phase 5b findings (carry into 5c)") MCP server (gcc-canvas-mcp, stdio, official SDK v2) over @gcc/node: validate_preset, render_preset (PNG image block, optional SVG text), list_shipped_presets, get_formula_reference, save_preset to a configured folder, list_saved_presets and load_preset to read saved presets back.` and add `5c. (NEXT) Live link: a WebSocket bridge between the MCP server and the open browser tab (show a preset in the browser, read the current preset back), tools added next to the 5b tools.` Leave line 6 ("Later") as is except remove "live chat-to-browser link" from it (it is 5c now).
  - "Tech stack": the workspaces line becomes `pnpm workspaces: core, node, cli, mcp, web`; add `MCP server (@gcc/mcp): official MCP TypeScript SDK v2 (@modelcontextprotocol/server), stdio transport, bundled by Vite SSR like the CLI.`
  - Add "Phase 5b decisions (MCP)" with the bullets of this plan's "Design decisions made in this plan" (SDK choice and why v2; stdio only; package, bin and bundling with the SDK external; save-folder configuration; save safety; render limits table; tool surface and why no resources or prompts; guide generated from the library; stdout discipline; error mapping; the 5c door; the user decisions of 2026-12-06).
  - Add "Phase 5b findings (carry into 5c)": installed versions (`@modelcontextprotocol/server`, `@modelcontextprotocol/client`, `zod`), final test counts for every package, bundle size, everything measured in Task 11 (timings, RSS, PNG and SVG sizes at the limits, start-up time, whether the limits changed), the session transcript highlights (tool list, one example reply per tool, how the images looked, the Claude Code result or "not run" with the reason), the messages table of Task 11 Step 3, deviations from this plan (read each task's "As built" notes: SDK external or bundled, `instructions`, `getDefaultEnvironment`, `callTool` shape, protocol version of the raw session), and the known limits and follow-ups: rendering blocks the event loop (a worker thread would let the server answer while rendering, and allow cancellation); the SVG memory budget in the library (5a follow-up) is only approximated here by a cell-layer limit; `safePresetFileName` duplicates the web's `safeFileName` (move into `@gcc/node`); `describeEvalError` still duplicates the web's `describeError`; `load_preset` refuses names that are not plain safe names, so presets put into the folder by hand under other names (spaces, accents, over 60 characters) are neither listed nor loadable; no way to delete or rename a saved preset from the tools; no resources or prompts; Skia output is machine-specific; the guide in tool descriptions costs tokens on every session (its length is recorded); for 5c: where the bridge plugs in (`createServer`, `source.ts`, `server.ts` registration list), that tool handlers are SDK-free and take plain arguments, that limits are constants in `limits.ts`, and that stdout must stay clean (a WebSocket server must log to stderr and bind to 127.0.0.1 only).

- [ ] **Step 4: Commit**

```bash
git status --short
git add packages/mcp/README.md docs
git commit -m "docs: record Phase 5b decisions and findings, add the MCP README"
```

- [ ] **Step 5: Final whole-branch review** (done by the controller, not by the implementer) against this plan and the design doc; reviewers must not leave probe, scratch or temp files and `git status --short` must be clean. Check in particular: no file in `packages/core`, `packages/node`, `packages/cli` or `packages/web` changed (`git diff master --stat`); no `console.log`, `console.info`, `process.stdout` or `process.exit` in `packages/mcp/src` except the two documented places (`mcp.ts` rebinding and crash handlers; `main.ts` help and version); handlers import no SDK module; every limit message names the limit and the remedy; `save_preset` cannot write outside the folder (read `save.ts` and `safeName.ts` once more with hostile inputs in mind: Windows alternate data streams `name:stream`, trailing dots and spaces, device names, very long names, case-insensitive collisions `A.gcc.json` versus `a.gcc.json` which on Windows count as the same file and are caught by `lstat`/`wx`); the exact tool list in the integration test matches `server.ts`; the `forSdk` cast hides no real type problem; the tool descriptions match the code (defaults and limits are interpolated from `limits.ts`, not typed twice); the README's registration commands were really run (Task 11 Step 5) or are labelled as untested; docs match the code. Fix findings with tests first, then finish the branch (merge, PR or keep) per the project workflow.

---

## Self-review (against the Phase 5b scope)

- **(1) `validate_preset` and `render_preset`; PNG as an image block, optional SVG as text; preset JSON or shipped name; width, transparent, seed:** Task 3 (`source.ts`: object or string JSON or shipped name), Task 5 (`handleValidate`), Task 6 (`handleRender`: image block, text summary, SVG as a third text block when `svg: true`, width/transparent/seed, partial success when only the SVG is refused), Task 9 (schemas and descriptions), Task 10 (over stdio).
- **(2) List shipped presets and the formula reference (functions, variables, constants, properties, shapes):** Task 5 (`handleListShipped` with optional full JSON, `handleReference` with five topics from `formulaReference()`), Task 9 registration, Task 10 tests.
- **(4) Added by the user 2026-12-06: `list_saved_presets` and `load_preset`:** design bullet "Reading back what was saved", Task 2 (the two listing constants are added in Task 8 Step 1, next to the other limits), Task 8 (`handleListSaved`, `handleLoad`: unset folder is an error, not recursive, sorted, 200-file and 100,000-byte inspection caps, regular files only, size cap, load refuses names that are not already plain safe names, hostile-path tests including a real secret file outside the folder, five mutation checks), Task 9 (registration, descriptions that say whether a folder is configured, the instructions string), Task 10 (tool list pinned at seven, round trip over stdio, hostile names over stdio), Task 12 (README and design doc).
- **(3) Save a preset to a configured folder:** Task 2 (`--preset-dir` / `GCC_PRESET_DIR`, absolute only, unset means refused), Task 4 (safe names), Task 7 (`handleSave`: validation, size limit, `wx`, atomic overwrite, regular files only, containment check, hostile-input tests, mutation checks), Task 10 (over stdio, env versus argument).
- **SDK choice and zod compatibility:** "Verified while writing" and "Design decisions" (v2 packages because 1.x is the maintenance line; `zod ^4.2.0` versus the repo's 4.6.7; gate in Task 1; fallback files named).
- **Stdio only, package location, bundling:** decisions; Task 1 (config, shebang from entry, SDK and canvas external, fallbacks), Task 10 (bundle assertions).
- **Render limits and risk checks, blocked requests as `isError`:** decisions table; Task 2 (`limits.ts`), Task 6 (checks before and after rendering; core's risk checks still run in the library), Task 11 Step 2 (measure and adjust).
- **stdout discipline:** decision; Task 9 (rebinding, hygiene test), Task 10 (raw-session test plus mutation checks), Task 11 Step 4.
- **Error mapping and tool descriptions that teach formulas (no comparison operators):** Task 3 (`failureResult`), Task 5 (`buildFormulaGuide` generated from the library, skeleton validated by a test), Task 9 (descriptions), Task 10 (`/no comparison/` asserted in `tools/list`).
- **Structured content plus text; resources and prompts decided (none, YAGNI):** decisions; handlers return both; output schemas validated by the SDK at run time (Task 10 would fail on a mismatch).
- **Registering with Claude Code (`claude mcp add`, `.mcp.json`) and real end-to-end verification:** Task 11 (scripted JSON-RPC session with images viewed, limits measured, edge cases, optional one-shot `claude -p` run with a throwaway config), Task 12 Step 2 (README commands).
- **Tests:** unit tests per handler (pure functions), spawn integration tests with the SDK client over stdio against the built bundle, a raw JSON-RPC test, mutation checks named for the places a test could pass silently (traversal, overwrite, caps, stdout, save folder wiring); existing counts 325 / 64 / 377 / 76 asserted in Tasks 1, 9 and 11.
- **Docs and finish:** Task 12 (README, design doc "Phase 5b decisions" and "Phase 5b findings", Phases list 5b done and 5c next, commit, review and finish text for the controller).
- **Placeholder scan:** every code step has complete code or an exact edit; commands have expected results. Judgment calls left to the implementer are named with the rule: the guide length (shorten to names if over 3500 characters), the limit values (measured in Task 11 with a test-first rule), the SDK option names that were not confirmed from the docs (`instructions`, `getDefaultEnvironment`, `callTool` shape, `z.looseObject`; each has a stated fallback), the `render.test.ts` helper cleanup (spelled out in Task 6), the non-finite test formula, and the SDK's wording in input-validation messages (fix the test pattern, not the product).
- **Type consistency:** `ToolResult`, `TextBlock`, `ImageBlock` (Task 3) are what every handler returns and what `forSdk` hands to the SDK. `PresetSourceArgs` (Task 3) is extended by `RenderArgs` and `SaveArgs` and used as-is by `handleValidate`; `presetSourceShape` (Task 3) is spread into the `inputSchema` of the three preset-taking tools (Task 9). `Config.presetDir` (Task 2) is `SaveDeps.presetDir` (Task 7), which `handleListSaved` and `handleLoad` (Task 8) take as well; the structured keys of those two (`folder`, `presets[]` with `fileName`, `bytes`, `valid`, `name`, `grid`, `layers`, `sliders`, `error`, `note`, `truncated`; `fileName`, `path`, `name`, `bytes`, `json`) equal their `outputSchema` in Task 9, and `NO_FOLDER_MESSAGE` (Task 8) is the read-side twin of `SAVE_DISABLED_MESSAGE` (Task 7). `REFERENCE_TOPICS` (Task 5) is the `z.enum` in Task 9. The structured output keys in each handler (`valid`, `errors`, `warnings`; `name`, `width`, `height`, `bytes`, `seed`, `transparent`, `svgIncluded`, `warnings`; `presets[].slug...json`; `saved`, `name`, `fileName`, `requestedName`, `path`, `bytes`, `overwritten`) equal the `outputSchema` of the same tool in Task 9 (`handleValidate` also returns `name`, `grid`, `layers`, `sliders` only when valid, matching the optional fields). Constants named in tests (`MCP_DEFAULT_WIDTH`, `MCP_MAX_WIDTH`, `MCP_MAX_PIXELS`, `MCP_MAX_PNG_BYTES`, `MCP_MAX_CELL_LAYERS`, `MCP_MAX_SVG_CELL_LAYERS`, `MCP_MAX_SVG_CHARS`, `MCP_MAX_PRESET_CHARS`, `MAX_FILE_NAME_CHARS`) are all defined in `limits.ts` (Task 2).
- **Known risks to watch while implementing:** the v2 SDK is new and its docs are partly thin (Task 1 is the gate); Rolldown honouring `rollupOptions.external` together with `ssr.noExternal: true` (fallbacks given); two zod copies (ours bundled, the SDK's external) agreeing through the Standard Schema interface (the `tools/list` description test would show a problem); the `serveStdio` start-up handshake with a raw `initialize` (the raw session test records the version it accepts); the process not exiting when stdin closes (a test); Windows file-system behaviour for the atomic overwrite (`rename` over a file another program has open fails with a readable error, covered by the io mapping); memory and time at the limits (measured in Task 11).

---

## After this plan: Phase 5c (not part of this plan)

5c is the live link between the chat agent and the open browser tab: a WebSocket bridge so that an agent can show a preset in the running web app and read back what the user is looking at, instead of working only with files and images. Nothing in 5b implements it; 5b only keeps the door open:

- **Where it plugs in.** `createServer(config)` in `server.ts` is the single place a bridge dependency is passed (for example `createServer(config, { bridge })`), and its factory shape is what `serveStdio` wants, so a WebSocket listener's lifetime can follow the server instance. New tools are registered next to the existing seven; handlers stay SDK-free functions that take plain arguments plus `deps`, so a bridge-backed tool is tested the same way (fake bridge, no browser).
- **Naming.** The seven 5b tools are stateless verbs on a preset or on the preset folder (`validate_preset`, `render_preset`, ...). 5c tools are about the live session and should be named for that (for example `get_browser_preset`, `show_in_browser`) rather than overloading these.
- **One place to resolve a preset.** `source.ts` is where `preset` or `shipped` becomes a `Preset`; 5c adds a third source there (the preset currently open in the browser), and `validate_preset`, `render_preset` and `save_preset` all get it without further change (render would then match what the user sees, using the same library).
- **Constraints 5c must respect.** Standard output stays protocol-only (the bridge logs to stderr); bind to `127.0.0.1` only and authenticate the page (a random token in the URL the agent opens, checked on the socket) because any local web page could otherwise reach a loopback socket; the web app gains a small client in `packages/web` (the first change to the web package since 4b, with its own tests); the stdio server and the WebSocket listener share one process, so rendering must stop blocking the event loop (the worker-thread follow-up in the 5b findings) before a live link is pleasant.
