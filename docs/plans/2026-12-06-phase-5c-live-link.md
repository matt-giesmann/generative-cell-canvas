# Phase 5c: The Live Link (MCP agent <-> the open browser tab) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a chat agent (Claude Code through the 5b MCP server) work with the web app tab the user has open, while the user watches. The agent can read the tab's current preset and a PNG of what the tab draws (5c-1), push a whole preset into the tab with the same effect as Import JSON (5c-1), and make fine-grained edits (5c-2): a layer's formula for one property, a layer's shape, add, remove and move layers, sliders (add, remove, value, range, name), grid kind, columns and rows, seed and background. The user sees an "Agent connected" indicator, can pause or disconnect at any time, and can undo what the agent changed. Nothing connects by itself: the user opens a link the agent gives them (or pastes it) and presses Connect.

**Architecture:** The MCP server process (`gcc-canvas-mcp`) hosts a WebSocket server on `127.0.0.1` (random port, per-run random token, started lazily by the first `live_connect_link` call). The browser tab is the WebSocket client. The wire protocol (JSON messages, request/response with ids, versioned hello, error codes, edit operations, limits, link format) is defined once, with zod schemas, in a new small framework-free package `packages/bridge` (`@gcc/bridge`) imported by both `@gcc/mcp` and `@gcc/web`. In the tab, a framework-free client (`web/src/bridge/client.ts`) speaks the protocol and calls handlers; handlers read the app state through refs and change it ONLY by dispatching new pure reducer actions, so agent edits pass through exactly the same validation as the UI (`parsePreset` via `toPreset`, `PRESET_LIMITS`, the 100 x 100 web cap). The reducer gains a revision counter (for conflict detection), an outcome slot (so a reply is built from the committed state, race free) and a one-level agent undo.

**Tech Stack:** Node 22.12+, TypeScript, Vitest, Vite 8, the MCP SDK v2 already used by 5b, **`ws` 8 (Node side only)**, the browser's built-in `WebSocket`, zod 4, React 19 (web), Playwright MCP tools for the real-browser verification.

**Branch:** `phase-5c-live-link` (created by the controller from `master` after this plan is committed).

**Split:** one file, two parts, each ending in a merge point. **5c-1 (Tasks 1 to 10):** the bridge, the connect panel and badge, pause/disconnect/undo, and the tools `live_connect_link`, `live_get_state`, `live_screenshot`, `live_set_preset`. **5c-2 (Tasks 11 to 16):** the typed edit operations, the reducer support, the `apply_edits` bridge method, the tool `live_apply_edits`, and the final docs. 5c-1 is useful and releasable on its own. If the branch is merged after Task 10, do 5c-2 on a new branch `phase-5c2-live-edits` from `master`.

---

## Notes that apply to every task

- Repo: `C:\Users\mgiesman\Documents\Projects\generative-cell-canvas`. Needs Node 22.12+. `nvm use` does NOT work in this shell. Put this at the start of EVERY Bash call: `export PATH="/c/Users/mgiesman/AppData/Local/nvm/v22.22.3:/c/Users/mgiesman/AppData/Roaming/npm:$PATH"`. Bash cwd resets between calls, so also prefix every command with `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas &&`, and run pnpm with `< /dev/null`. The first pnpm run in a session is slow; wait for it. There is no python; use `node -e` for scripting. Do not use bash heredocs to write files; use the Write and Edit tools. Git Bash does not convert `/c/...` paths for Node: pass Windows paths (`C:\Users\...`) or relative paths to anything that is a Node program.
- **Registry.** `.npmrc` points at `https://registry.npmjs.org/`. Task 1 Step 1 checks that `ws` and `@types/ws` resolve. If a command fails with a network error, STOP and tell the controller; do not edit registry settings and do not read or print `.npmrc` files. When running `npm view` outside the repo, pass `--registry=https://registry.npmjs.org/`.
- Commands: `pnpm test` (all), `pnpm --filter @gcc/mcp test`, one file: `pnpm --filter @gcc/web exec vitest run src/path/file.test.tsx` (same with `@gcc/bridge`, `@gcc/mcp`, `@gcc/core`, `@gcc/node`, `@gcc/cli`), `pnpm typecheck`, `pnpm --filter @gcc/mcp build` (writes the git-ignored `packages/mcp/dist/mcp.js`), `pnpm --filter @gcc/web build`. Baseline before this plan: **325 core, 64 node, 377 web, 76 cli, 133 mcp (+3 skipped)**. Every existing test must keep passing unless a task says it is updated (the only updates expected are the pinned tool-list tests, the config tests whose `toEqual` shapes gain the `live` key, and `server.test.ts`/`mcp.spawn.test.ts` hygiene lists). **No file in `packages/core`, `packages/node` or `packages/cli` is edited by this plan** (final check: `git diff master --stat` shows only `packages/bridge`, `packages/mcp`, `packages/web`, `pnpm-lock.yaml`, `docs`). Tests have a 30 s timeout (copy the config for the new package).
- Commit after each task with the message given and the trailer `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Check `git status --short` before committing. No scratch, probe or temp files in the repo, ever. Test temp files go to `os.tmpdir()` and are removed in `afterEach`; manual verification files go to `C:\Users\mgiesman\scratch-gcc-live` (outside the repo, deleted at the end of Task 10 and Task 15).
- TDD: write the test, see it fail for the stated reason, implement, see it pass. Where a test could pass without testing anything (token check, origin check, host check, revision check, single tab, caps, pause, stdout purity, shutdown), the task has a **mutation check**: break the product code on purpose, see the test fail, restore (`git checkout -- <file>`), see it pass. Write the outcome in the commit message body or an "As built" note.
- If you deviate from the plan, update that task's section in this file in the same commit (add an "As built" note).
- **Nothing in this plan's code has been run.** It was written against HEAD `bf8ccf0`, the source of the packages named below, and the SDK `.d.mts` files in `packages/mcp/node_modules`. Where a call could not be confirmed, the step says so and what to do if it is wrong.
- Facts about the code this plan relies on (read at HEAD `bf8ccf0`):
  - **Web state.** `packages/web/src/state/editorState.ts`: `EditorState { gridKind, colsText, rowsText, seed, background, layers[{id, shape, formulas}], selected, sliders[{id, name, value, min, max, step}], nextId, loadCount }`; pure `reducer(state, action)` with actions `setGridKind, setCols, setRows, setSeed, setBackground, addLayer, removeLayer, moveLayer (index, delta +-1), selectLayer, setShape, setFormula (index, property, text), addSlider, updateSlider (id, patch), removeSlider, loadScene, loadPreset`; `addLayer` and `addSlider` are ignored at `PRESET_LIMITS.layers`/`.sliders` (32); `updateSlider` silently ignores an invalid range or step (`applySliderPatch`) and clamps the value; `loadPreset` assigns ids, sets `selected: 0` and bumps `loadCount`; `initialState(preset)`. `toPreset(input, name?)` (`state/toPreset.ts`) clamps cols and rows with `parseDim` (1 to 100, `MAX_DIM`), drops blank formulas and blank slider names, and ends with core's `parsePreset`, so a returned preset is always valid. `FrameInput` is the 7 image-deciding fields; `useFrameInput(state)` returns an object whose identity changes only when one of them changes (so a tab switch does not redraw).
  - **Frames.** `computeFrame(input)` never throws and returns `{ ok: true, frame: { grid, scene, width, height, warnings } }` or `{ ok: false, error, layerIndex?, property?, formula?: { message, start, end } }`; it reports the FIRST error only, and `error` text says "layer N" with N 1-based. `useFrameState(state, delayMs)` returns `{ result, pending }`; above 2,500 cells an edit waits 120 ms (max 300 ms) and `pending` is true meanwhile with the previous result still shown. `frameForExport(input, shown, pending)` returns `shown` when not pending, otherwise computes the CURRENT input synchronously; an error is returned as an error, never the stale image.
  - **PNG.** `export/png.ts` `renderPng(frame, { widthPx, transparent }, createCanvas?)` returns `{ blob, width, height }` or throws `ExportError`; `exportSize(grid, widthPx)` and `describeExportRisk` come from core.
  - **Autosave and presets.** `useAutosave(state, store)` writes the draft from `useFrameInput(state)` 500 ms after the last change (2000 ms max-wait), on `pagehide`, hidden and unmount; `PresetStore` is localStorage under `gcc.presets.v1` and `gcc.draft.v1`; `PresetsPanel` owns the Save/Load/Delete buttons and the `name` text (lifted into `App`). `ExportImport.importText` parses with `parsePreset` first and dispatches `loadPreset` only for a valid preset, and fills the name field.
  - **Editors.** `FormulaEditor` (CodeMirror 6) applies an outside `value` change with `addToHistory: false` and the `External` annotation, so Ctrl-Z in a formula field never reverts to a pre-outside-change text and a change from outside is not echoed back as an edit. Layers are shown 1-based in the UI ("layer 1").
  - **App.** `main.tsx` renders `<App frameDelayMs={FRAME_DELAY_MS} />` with no StrictMode. The web dev server is plain `vite` (default port 5173, no `server` options). `pnpm --filter @gcc/web build` exists (static files, never deployed anywhere); there is no preview script.
  - **Core.** `PRESET_LIMITS { nameLength: 80, layers: 32, sliders: 32, formulaLength: 2000, cellLayers: 4_000_000 }`; `parsePreset(unknown)` returns `{ ok: true, preset } | { ok: false, errors }`; `serializePreset`. Core and node both pin zod 4.6.7. Core's `package.json` pattern for a source-consumed workspace package: `"main": "src/index.ts"`, `"types": "src/index.ts"`, `"type": "module"`, tsconfig `extends ../../tsconfig.base.json` with `lib: ["ES2022"]`, `include: ["src"]`.
  - **MCP (5b).** `createServer(config)` registers 7 tools through `guarded(name, handler)`; handlers return `ToolResult` (`textResult`, `errorResult`, `failureResult` in `results.ts`) and never import the SDK; `source.ts` has `presetSourceShape`, `resolvePresetSource`; `limits.ts` constants (`MCP_DEFAULT_WIDTH` 800, `MCP_MAX_WIDTH` 1600, `MCP_MAX_PNG_BYTES` 2,000,000, `MCP_MAX_PRESET_CHARS` 1,000,000); `config.ts` `parseConfig(argv, env)` with `parseArgs` strict; `main.ts` calls `serveStdio(() => createServer(config))`; `mcp.ts` imports `./stdoutGuard` first and installs crash handlers; `log()` writes to stderr; `server.test.ts` greps `src` for `console.log|info|debug`, `process.stdout` (exempting `stdoutGuard.ts` and `main.ts`) and for `process.exit(` (exempting `mcp.ts`); `mcp.spawn.test.ts` pins the exact tool list ("lists exactly the seven tools"); `vite.build.config.ts` keeps `/^@modelcontextprotocol\//` and `@napi-rs/canvas` external and bundles everything else. `@gcc/node` exports `readPngHeader`, `MIN_SEED` (-2,147,483,648), `MAX_SEED` (2,147,483,647), `parsePresetText`, `renderPresetToPng`.
  - **SDK.** `serveStdio(factory, options?)` returns `{ close(): Promise<void> }`; the stdio transport closes itself when stdin reaches end-of-file and "a server that holds no other keep-alive handles will then exit naturally" (SDK `.d.mts` doc). A WebSocket server IS a keep-alive handle, so the bridge must be stopped explicitly (Task 4).
- **Verified while writing this plan** (registry, no code run): `ws` latest 8.23.1 (engines `node >=10`, no required dependencies; `bufferutil` and `utf-8-validate` are optional and not needed), `@types/ws` latest 8.18.2. The `ws` package exposes ESM named exports through its `wrapper.mjs` (`import { WebSocketServer, WebSocket } from "ws"`); confirm in Task 1.

## File structure

New package `packages/bridge` (`@gcc/bridge`, source-consumed like core, no build step):
- `package.json`, `tsconfig.json`, `vitest.config.ts`
- `src/index.ts` (exports), `src/protocol.ts` (version, close codes, error codes, message and method schemas, result types), `src/limits.ts` (`BRIDGE_LIMITS`), `src/link.ts` (`buildLink`, `parseLink`), `src/edits.ts` (5c-2: the edit operation schemas), each with a `.test.ts`.

`packages/mcp` (additions):
- `src/bridge/auth.ts` (`tokensEqual`, `hostAllowed`, `originAllowed`, `makeToken`), `src/bridge/bridge.ts` (`Bridge`: listener, hello, single tab, requests), each with a test; `src/bridge/live.ts` (`BridgeLike` interface the handlers use).
- `src/tools/live.ts` (+ test): `handleConnectLink`, `handleLiveState`, `handleLiveScreenshot`, `handleLiveSetPreset`, (5c-2) `handleLiveApplyEdits`.
- `src/testing/fakeTab.ts`: a `ws` client that acts as the browser tab (tests only).
- `src/live.spawn.test.ts`: end-to-end tests against the built bundle.
- Edits: `config.ts` (+ test), `main.ts`, `server.ts`, `vite.build.config.ts`, `package.json` (`ws`, `@types/ws`, `@gcc/bridge`), `README.md`.

`packages/web` (additions):
- `src/bridge/client.ts` (+ test): framework-free socket client. `src/bridge/handlers.ts` (+ test): the bridge methods. `src/bridge/useAgentBridge.ts` (+ test): the React hook. `src/bridge/base64.ts` (+ test). `src/test/fakeSocket.ts` (tests only).
- `src/components/AgentPanel.tsx` (connect panel, + test), `src/components/AgentBadge.tsx` (indicator and controls, + test).
- 5c-2: `src/state/agentEdits.ts` (+ test): the pure edit application.
- Edits: `src/state/editorState.ts` (+ test), `src/App.tsx` (+ test), `package.json` (`@gcc/bridge`).

Root: nothing (the `gcc-mcp` script already exists). Docs: `packages/mcp/README.md`, design doc (Task 16).

## Design decisions made in this plan

Decided by the user on 2026-12-06 and implemented as stated: (1) fine-grained live edits plus read, screenshot and whole-preset push; (2) the MCP server process hosts a localhost-only WebSocket server and the browser tab is the client; (3) explicit connecting only (a Connect panel plus a link a tool returns; nothing auto-connects), with Origin and token validation, one tab at a time, clean close.

### Library and package layout

- **WebSocket library: `ws` 8 on the Node side, the built-in `WebSocket` in the browser, nothing hand-rolled.** RFC 6455 has enough corners (masking, fragmentation, control frames inside fragments, close handshake, UTF-8 validation, payload limits) that a hand-rolled server is a security liability for a listener that exists to be an authenticated door. `ws` is the de-facto implementation, has no required dependencies, supports `maxPayload`, `noServer` mode (so the Origin and Host checks happen BEFORE the upgrade completes), ping/pong and clean `close`. Node 22 has a WebSocket CLIENT but no server. Rejected: `socket.io` (own protocol on top, heavier, not needed), `uWebSockets.js` (native, install pain), `@fastify/websocket` (pulls a web framework). `ws` stays external in the bundle like the SDK (a CJS package with optional native requires: not worth bundling); it is a runtime dependency of `@gcc/mcp` resolved from `packages/mcp/node_modules`. `@types/ws` is a dev dependency.
- **Protocol types live in a new `@gcc/bridge` package, not in core and not duplicated.** Core is "headless domain, no I/O"; a wire protocol with close codes, timeouts and link syntax is not domain. Putting the schemas in `@gcc/mcp` would make the web import a server package (and its Node-only code); duplicating them guarantees drift. A package with only zod and types, source-consumed exactly like core (no build, bundled by Vite into both consumers), is the smallest thing both sides can import. It depends on `@gcc/core` for the `Preset` TYPE only. The schemas validate on BOTH sides (the tab never trusts the socket; the server never trusts the tab).

### Connecting and the link

- **Link: a URL fragment, not query parameters.** `http://localhost:5173/#bridge=PORT&token=TOKEN`. A fragment is never sent to the web server, so the dev server's request log, any proxy and the `Referer` header never see the token; query parameters would. On load the app parses `location.hash`, immediately removes it with `history.replaceState` (so the token is not left in the address bar, history entry, or a bookmark), keeps port and token in memory only, shows the Connect panel with "A link from an agent is ready" and does NOT connect. Pressing Connect is the explicit act. The panel also accepts a pasted link (the whole URL or just the fragment text) for a tab that is already open at another address. The token is never written to `localStorage`, `sessionStorage` or the draft, and is not rendered into the DOM text.
- **What the link points at.** The dev server (`pnpm dev`, `http://localhost:5173`) is the only way the web app is served today (`vite build` makes static files but nothing hosts them; there is no preview script and none is added). The link's address part comes from server configuration, never from a tool argument (an agent must not be able to point the user anywhere): `--web-url URL` or `GCC_WEB_URL`, default `http://localhost:5173`. If the dev server picks another port, or the user serves the build somewhere, they set it once.
- **The tab connects only to `ws://127.0.0.1:PORT/gcc-bridge`.** The link carries a port and a token, never a host, so a hostile link cannot make the tab talk to a remote machine. The port must be an integer 1 to 65535 and the token 16 to 128 characters of `[A-Za-z0-9_-]`.
- **Lifecycle: lazy start.** The listener starts on the first `live_connect_link` call (not at start-up, not on other `live_*` calls). Most MCP sessions never use the browser, and a process that opens no port unless asked is the least surprising and the smallest attack surface; the other `live_*` tools answer "no tab connected, call live_connect_link" when nothing is listening. `--no-live` switches the whole feature off (the tools stay registered so the tool list is stable, and say it is switched off). The listener is closed when stdin closes (Task 4) and on `Bridge.stop()`.
- **Port and configuration** (arguments or environment, argument wins, empty counts as unset like `--preset-dir`): `--bridge-port N` / `GCC_BRIDGE_PORT` (0 to 65535, default 0 = the operating system picks a free port; a fixed port gives a stable address for firewalls and debugging, the token is still new on every run); `--web-url URL` / `GCC_WEB_URL`; `--allow-origin ORIGIN` (repeatable) / `GCC_BRIDGE_ORIGINS` (comma separated) for extra allowed page origins; `--no-live`.
- **Origin allow-list:** the origin of `--web-url` (default `http://localhost:5173`) plus any `--allow-origin`. Compared as exact strings after normalising with `new URL(x).origin`; a missing Origin (a non-browser client) and `null` are refused. `http://127.0.0.1:5173` is NOT the same origin as `http://localhost:5173` and is refused unless configured (the tab's failure message names the page's own origin so the user can fix it). The check runs in the HTTP upgrade handler, before the socket exists, as `403`.
- **Host header check** (`127.0.0.1:PORT` or `localhost:PORT` only) in the same place, against DNS rebinding.
- **Token:** 24 random bytes, base64url (32 characters), made per run (and again by `live_connect_link` with `renew: true`). It travels in the FIRST message (`hello`) over the socket, never in the socket URL, so no HTTP-level log can contain it. Compared in constant time (`timingSafeEqual` over the SHA-256 digests of both strings, so lengths do not leak). There is NO lockout (review fix, 5c-1 findings): the token has 192 bits, so guessing is not the threat, and a global lockout would let any local process with the allowed Origin keep the real tab out. Instead one failed hello closes that socket and anything else it sent is ignored; before its hello a socket may send at most 1 KB (`maxHelloBytes`, enforced by the receiver and again before parsing); at most 8 sockets wait for a hello and a newcomer closes the OLDEST of them (4408) instead of being refused. It is never logged (a test checks stderr).
- **One tab at a time.** A second tab that authenticates while one is connected is refused with close code 4409 and the tab shows "Another tab is already connected to the agent; disconnect it there first". It does NOT replace the first (silently moving control to a different tab would be surprising mid-edit). Order matters: the busy answer is only given after a valid token, so an unauthenticated peer cannot learn whether a tab is connected. A stale connection (the user closed or reloaded the tab without a clean close) is removed by a ping every 15 s (terminated after two missed pongs), and `live_connect_link` with `renew: true` drops the current tab at once and makes the old link useless.
- **What happens when no tab is connected:** every `live_*` tool except `live_connect_link` returns `isError` with: "No browser tab is connected to the agent link. Call live_connect_link, show the link it returns to the user, and ask them to open it in their browser and press Connect in the Agent panel. Then call this tool again." (When live is switched off: "The live link is switched off on this server (started with --no-live).")

### Protocol

JSON text frames only (a binary frame closes the socket with 4400). Message kinds (all defined as zod schemas in `protocol.ts`):

```
tab -> server  hello     { type: "hello", protocol: 1, token, client: { app: "gcc-web", version } }
server -> tab  welcome   { type: "welcome", protocol: 1, server: { name, version }, limits: { ... } }
server -> tab  request   { type: "request", id: "r17", method, params }
tab -> server  response  { type: "response", id: "r17", ok: true, result }  |  { ..., ok: false, error: { code, message, data? } }
tab -> server  event     { type: "event", name: "paused", paused: boolean }
```

- **Versioned hello.** `protocol` must equal 1 or the server closes with 4400 ("protocol N is not supported; update the app or the server"). A later protocol bump is a new number, not a silent change.
- **Ids and ordering.** The server numbers requests `r1, r2, ...`; the tab echoes the id; replies match by id (the server never assumes order). The server sends ONE request at a time to the tab (queue of at most 8 waiting; the 9th gets `busy`), because the tab applies edits in order and the reducer outcome slot holds one answer.
- **Timeouts** (server side, per method, in `BRIDGE_LIMITS`): `get_state` 10 s, `set_preset` 20 s, `apply_edits` 20 s, `screenshot` 30 s. On a timeout the server answers the tool call with code `timeout`, forgets the id and ignores a late reply. (Rendering in the MCP process blocks its event loop for up to about 3 s, 5b finding; heartbeats tolerate two missed intervals of 15 s, so a long render cannot drop the tab.)
- **Error codes** (`ERROR_CODES`): `no_tab`, `busy`, `timeout`, `paused`, `stale_revision`, `invalid_edit`, `invalid_preset`, `formula_error` (only for screenshot: the current scene cannot be drawn), `too_large`, `rate_limited`, `unknown_method`, `bad_request`, `export_failed`, `internal`. Close codes (`CLOSE_CODES`): 1000 normal, 1001 going away, 4400 protocol error, 4401 bad token, 4408 hello timeout (5 s), 4409 another tab connected, 4410 link renewed, 4429 too many messages.
- **Methods.** 5c-1: `get_state`, `screenshot`, `set_preset`. 5c-2 adds `apply_edits`. (Before 5c-2 the tab answers `unknown_method`.) Only these exist: the bridge has no method that reads or writes saved presets, `localStorage`, files or downloads, navigates, or runs script. That is the whole capability surface of the agent in the tab.
- **Size limits.** The server's `maxPayload` for inbound frames is 4 MiB (a 2,000,000 byte PNG is 2.67 MB of base64, so a screenshot fits and nothing larger does); server to tab messages are limited to 1,200,000 characters (a preset of at most 1,000,000 characters plus the envelope), checked before sending; the tab refuses a message longer than that before `JSON.parse`. Inbound rate: more than 200 messages in 10 s closes the socket with 4429.

### How edits reach the web app (and stay valid)

- **New reducer actions, no reuse of UI actions from outside, no change to the existing ones:** `{ type: "applyAgentPreset", requestId, preset, baseRevision? }` (5c-1), `{ type: "applyAgentEdits", requestId, edits, baseRevision? }` (5c-2), `{ type: "undoAgent" }`. The reducer stays pure; all validation and application happens inside it, so it is atomic with respect to the user's own dispatches (the React queue serialises them). Inside, `applyAgentPreset` runs the existing `loadPreset` code path (same ids, `selected: 0`, `loadCount` bump, the same clamping of the grid to 100 x 100 as an import), and `applyAgentEdits` composes the EXISTING per-field actions (`setFormula`, `setShape`, `setCols`, ...) after validating each operation against the working state. So a formula edit by the agent and by the user run the same reducer code.
- **The answer comes back through state.** The reducer cannot return a value, so it records `agentOutcome: { requestId, ok, ... }` in the state. The hook registers a waiter per request id and resolves it in an effect when `state.agentOutcome.requestId` matches; the reply (new revision, formula error of the committed scene, warnings) is built from the committed state. No race between "validate on a ref" and "apply in the reducer".
- **Same validation as the UI, and stricter where silence would mislead an agent.** Limits: layers and sliders at most 32 (the UI's disabled button, the reducer's ignore), formulas at most 2000 characters, grid 1 to 100 per side (the UI clamps; an agent's `setGrid` over 100 is REFUSED with a message, because a silent clamp would make `get_state` disagree with what the agent asked for; `set_preset` with a larger grid is clamped with a warning, exactly like Import), seed a whole number in `MIN_SEED..MAX_SEED` (the same range `render_preset` accepts, so a screenshot equals a render at that seed), slider range (`min < max`, `step > 0`, finite) refused rather than ignored (the UI ignores silently, an agent would not notice), a value outside the range refused, duplicate slider names refused, unknown layer index or property or shape refused with the list of valid ones. After every successful batch the reducer calls `toPreset` on the result: if core's `parsePreset` rejects it (bad slider name, anything the pre-checks missed) the WHOLE batch is rejected with those errors. Net effect: the agent can never put the app in a state that autosave or export would reject. Formula text itself is NOT rejected for being wrong: like the user typing, an edit that makes a formula fail to compile is applied and the error is reported (the canvas keeps the last good frame, the layer tab shows its error dot, and the reply to the agent carries the error with layer, property and character range).
- **Batches are atomic.** `apply_edits` applies all operations or none; an error names the index of the offending operation. Operations are validated in order against the working state, so `[addLayer, setFormula {layer: 2}]` works when there were two layers.
- **Selection:** agent edits do not move the user's selected layer tab (an agent changing which tab the user is looking at while they type is hostile); `selected` is only clamped when a layer is removed. `set_preset` selects layer 0, like any load.
- **Preset name:** `set_preset` and the edit operations do NOT change the name field of the Presets panel (it names the user's saved presets and export file names, and keeping it out of the agent's reach avoids an undo special case). Import is the exception to "same effect as Import JSON": it fills the name; the agent's push does not. `get_state` reports the current name.

### Conflicts, revisions, undo

- **Revision counter in the reducer state.** `EditorState.revision` starts at 0 and is incremented by one by every action that changes any of the 7 image-deciding fields (`gridKind, colsText, rowsText, seed, background, layers, sliders`), detected once in a wrapper around the reducer by reference comparison (every change there creates a new object), not by editing each case. Switching the layer tab does not change it. Typing a character does. `get_state` reports it; `set_preset` and `apply_edits` take an optional `baseRevision`: if it differs from the current revision the request is NOT applied and is answered `stale_revision` with the current revision (and `get_state`'s data, so the agent can retry without another call). Omitting `baseRevision` means last-writer-wins, which the tool descriptions explain and discourage. Every successful reply returns the new revision, so an agent can chain edits without re-reading while the user is idle, and the first user keystroke makes the next chained edit fail safe. A user typing continuously makes agent edits fail repeatedly: intended.
- **No locks and no focus detection.** If the agent (without `baseRevision`) edits the very formula the user is typing in, CodeMirror receives an outside change (not in its undo history, caret clamped); that is the documented cost of omitting `baseRevision`.
- **Undo: one level, an app-level Undo button, not CodeMirror history.** Agent changes are applied as outside changes, so Ctrl-Z inside a formula field does not revert them (and cannot, by the 3b design). Instead the reducer keeps `agentUndo: { before, afterRevision } | null`: `before` is the 7 content fields as they were before the agent's run. Consecutive agent requests with nothing in between from the user (`state.revision === agentUndo.afterRevision` when the next one arrives) KEEP the original `before`, so one click undoes the agent's whole run since the user last edited. The Undo button is shown only while `agentUndo.afterRevision === state.revision` (nothing has changed since); once the user edits, the agent's changes become part of the scene and the button disappears (restoring would destroy the user's work). `undoAgent` restores the content fields, clamps `selected`, bumps `loadCount` (the Scene JSON draft resets), keeps `nextId` (no id reuse) and clears `agentUndo`. Tested for: set then undo, coalescing across two requests, user edit invalidating undo, undo restoring sliders with their ids.
- **Interaction table.**

  | Part of the app | What an agent change does |
  |---|---|
  | Autosave (draft) | Same as a user edit: the draft is written 500 ms later. The draft is the scene the user sees. |
  | Saved presets store | Never touched: no bridge method can save, load or delete a saved preset. |
  | "Updating..." debounce (grids above 2,500 cells) | Same: the canvas and the hint follow `useFrameState`. The agent's REPLY and screenshot use `frameForExport(input, result, pending)`, i.e. the current input evaluated now, so they never describe a stale image. Cost: on 100 x 100 a reply computes once (about 0.25 s) and the debounced render computes again; documented, not optimised. |
  | CodeMirror history | Outside changes are not in the history (3b design). |
  | Export panel / settings | Exports see the current state like any other; settings untouched. |
  | Scene JSON panel | Its draft goes stale like after any UI edit (the amber hint exists). |
  | Preset name field | Untouched. |
  | Pause | Reads (`get_state`, `screenshot`) still work; `set_preset` and `apply_edits` are refused with `paused`. |

### What the agent sees

`get_state` returns: `revision`; `paused`; `name` (the Presets panel field, or null); `preset` (exactly `toPreset(input, name)`: grid clamped to what is on screen, blank formulas dropped, the same JSON that Export JSON would write, so it can be passed to `render_preset`, `validate_preset` and `save_preset` unchanged) or `null` with `presetErrors` when the scene cannot currently be a preset (for example the user is mid-typing in the columns box); `frame`: `{ ok: true, cols, rows, cellLayers, warnings }` or `{ ok: false, error, layerIndex, property, start, end }` (the FIRST formula error, as the UI shows it: that is all `computeFrame` reports); `pending` (a large-grid recompute is waiting); `undoAvailable`. `layerIndex` is 0-based, matching `preset.layers`; the app's own wording says "layer 1" (1-based); every tool description says so and `live_*` texts print both ("layer index 0 (layer 1 in the app)"). Render statistics are the cell and cell-layer counts and the evaluator's warnings (non-finite counts); timing is not reported (it is not measured in the tab for the shown frame).

### Screenshot

`screenshot` reuses the export path: `frameForExport(input, result, pending)` then `renderPng(frame, { widthPx, transparent })` (the export code, so it equals what Export PNG would write, with the preset's grid aspect). Default width 800, minimum 16, maximum 1600 and at most 2,000,000 bytes (the same numbers as `render_preset`, pinned equal by a test), returned as base64 inside the socket reply and then as an MCP image content block plus a text line (size, revision). If the current scene has a formula error the reply is the error (`formula_error`, with the message), NOT the last good image: the agent asked what the preset looks like, and the stale picture would mislead it; `get_state` still shows the error details. The server checks the PNG signature and that its header size equals the claimed width and height (`readPngHeader`) before passing bytes to the host, so a buggy or hostile tab cannot push garbage into the chat.

### Tools (new, prefix `live_`; the existing seven are untouched)

Five tools, not a dozen: reads and writes of the whole scene are separate because they have different shapes of result, but all fine-grained changes are ONE tool with a typed operation list (the user's own suggestion, and it fits an agent's way of working: a multi-step change is one call, atomic, with one revision and one reply, and the tool list stays short, which matters because 5b measured the tool list at 14 KB of context already).

| tool | part | what |
|---|---|---|
| `live_connect_link` | 5c-1 | Starts the listener (first call), returns the link to give the user and the connection status; `renew: true` makes a new token and drops the connected tab. |
| `live_get_state` | 5c-1 | The tab's preset JSON, revision, formula error, stats. |
| `live_screenshot` | 5c-1 | PNG of what the tab would export; `width`, `transparent`. |
| `live_set_preset` | 5c-1 | Replace the whole scene (preset JSON or shipped name) with the effect of Import JSON; `baseRevision`. |
| `live_apply_edits` | 5c-2 | A list of typed operations applied atomically; `baseRevision`. |

Annotations: `live_get_state` and `live_screenshot` read-only; `live_connect_link` not read-only (it opens a port and `renew` has an effect) but not destructive; `live_set_preset` and `live_apply_edits` `destructiveHint: true` (they change what the user is looking at; the Undo button exists, but a host should still ask). All have `outputSchema`s, text plus `structuredContent` like the 5b tools. Source resolution: `live_set_preset` uses `presetSourceShape`/`resolvePresetSource` (`preset` or `shipped`) unchanged. The "third source" idea from 5b (a `live` source for `render_preset`, `validate_preset`, `save_preset`) is NOT built: the agent already gets the exact preset JSON from `live_get_state` and passes it as `preset`; building it would add a stateful mode to three stateless tools. Revisit if agents keep doing the copy by hand.

### Edit operations (5c-2), defined once in `@gcc/bridge` (`edits.ts`)

A batch is `{ edits: Edit[] (1 to 100), baseRevision? }`. `layer` is the 0-based index into `preset.layers`. Slider operations address sliders by NAME (stable and visible in the JSON), not by the app's internal ids.

| op | fields | notes |
|---|---|---|
| `setFormula` | `layer`, `property`, `formula` | `""` clears the property to its default. Unknown property refused with the list. |
| `setShape` | `layer`, `shape` | Unknown shape refused with the list. |
| `addLayer` | `shape?` (default `polygon`), `formulas?`, `at?` | `at` is the insertion index (default: end); `formulas` are property to text. |
| `removeLayer` | `layer` | |
| `moveLayer` | `layer`, `to` | Paint order. |
| `addSlider` | `name`, `value?`, `min?`, `max?`, `step?` | Defaults like the UI's new slider (0.5, 0, 1, 0.01). |
| `setSlider` | `name`, `newName?`, `value?`, `min?`, `max?`, `step?` | Checked on the merged result. If only the range changes and the old value falls outside, the value is clamped (like the UI) and a warning says so. |
| `removeSlider` | `name` | Formulas that use it start failing (reported). |
| `setGrid` | `kind?`, `cols?`, `rows?` | `kind` is `square`, `hex-flat` or `hex-pointy`; cols and rows whole numbers 1 to 100. |
| `setSeed` | `seed` | Whole number `MIN_SEED..MAX_SEED`. |
| `setBackground` | `hue?`, `saturation?`, `lightness?` | Numbers; the preset schema decides their ranges (via the final `toPreset`). |

### Security (summary; each item has a test or a review check in the tasks)

Loopback bind (`127.0.0.1`, asserted by a test on `address()`); Host, Origin and token checks as above; no HTTP content is served (every non-upgrade request gets 404 with no body); `maxPayload`, queue, pending-hello (oldest evicted) and pre-hello size limits (no lockout, see the Token bullet); the token is in the link only (necessarily visible to the agent and the transcript, the host's problem; mitigations: per run, `renew`, loopback, Origin); no filesystem access of any kind from the bridge; the server never logs tokens, presets or message bodies (only method names, codes and byte counts, to stderr); standard output stays protocol-only (the existing hygiene test also covers the new files; `ws` is never given `console` as a logger); the web side never opens a socket by itself (a test with the hook mounted and a link in the hash asserts that no socket was created before the click, also under StrictMode); the tab refuses to connect anywhere but `127.0.0.1`. Considered and rejected: mutual authentication (the server proving it knows the token): a stale link pointing at a port another program now owns would let that program send edit requests; but those are the same requests the user could type, bounded and undoable, and the user pressed Connect on a link from their own agent. Residual risk is documented in the README.

### Web UI

- **Badge** (`AgentBadge`, in the left pane under the canvas, always visible while connected): a dot and "Agent connected" (or "Agent connected (paused)"), a Pause/Resume toggle button, a Disconnect button, and "Undo agent changes" (only while undo is available), plus a one-line "Last change: N edits just now". One `aria-live="polite"` text (no `role="status"`: `StatusBar` owns it).
- **Panel** (`AgentPanel`, in the right pane above Presets): heading "Agent link", text explaining what connecting allows, an input for a pasted link, a Connect button (enabled when a link is known), the connection status text and error messages with the reason (refused token, other tab connected, server unreachable, page origin not allowed). A link that arrived in the address bar shows "A link from an agent is ready (port N)". After a disconnect the same link can be used again with Connect (in memory only).
- **Pause** is held in the hook (a ref and a state flag), checked before dispatching a mutating request, and reported to the server with the `paused` event so `live_connect_link` can show it.
- **Rate limit in the tab:** at most 10 mutating requests per second (`rate_limited` with `retryAfterMs`), so a runaway agent cannot keep a 100 x 100 grid recomputing.

### Verification approach

Unit tests (bridge protocol, auth, reducer actions, client, handlers, components), MCP tests with a fake browser (`ws` client), an end-to-end test that spawns the BUILT server and connects a `ws` client as the tab, mutation checks for the security-relevant tests, and a real browser run (Playwright MCP tools; vite dev server on a spare port; the server driven by a scripted raw JSON-RPC process) in Task 10 and Task 15.

---

# Part A: 5c-1 (bridge, connect panel, read, screenshot, push preset)

### Task 1: Gate: dependencies and the three risky assumptions

**Files:** none committed except `pnpm-lock.yaml` and the package manifests of Task 2 (this task only installs and probes; probe code lives in `C:\Users\mgiesman\scratch-gcc-live`, never in the repo).

- [ ] **Step 1: Registry.** `pnpm view ws version < /dev/null` (expected 8.x; if 9.x or later, stop and ask the controller), `pnpm view @types/ws version < /dev/null`.
- [ ] **Step 2: Install.** `pnpm --filter @gcc/mcp add ws < /dev/null`, `pnpm --filter @gcc/mcp add -D @types/ws < /dev/null`. If pnpm reports ignored build scripts, do not approve anything (`ws` needs none). Record versions.
- [ ] **Step 3: Probe 1, `ws` under plain Node ESM.** In the scratch directory write `probe-ws.mjs` that imports `{ WebSocketServer, WebSocket }` from the absolute file URL of `ws` as resolved from `packages/mcp/node_modules/ws/wrapper.mjs`, starts a `noServer` server on an `http` server bound to `127.0.0.1` port 0, connects a client with an `Origin` header (`new WebSocket(url, { origin: "http://x" })`), echoes a message, and closes. Expected: it works, and `server.address()` reports `127.0.0.1`. Record the `ws` version.
- [ ] **Step 4: Probe 2, the process does not exit while the listener is open, and does when `stdin` ends and we close it.** Write `probe-exit.mjs`: starts the same server, then `process.stdin.on("end", () => server.close())`, run it with stdin piped and closed: record that without the close handler the process would stay alive (run once without it with a 3 s guard) and that with it the exit is immediate. This is the reason Task 4 has an explicit stop.
- [ ] **Step 5: Probe 3, the bundle keeps `ws` external.** Read `packages/mcp/vite.build.config.ts`; the plan's change is to extend the external pattern to `[/^@modelcontextprotocol\//, /^ws$/]`. Do not commit it yet (Task 4 does); try it in a copy of the config in the scratch directory pointing at a one-file entry that imports `ws`, build with Vite, confirm the output file contains `from "ws"` and no inlined `ws` source. If Rolldown inlines it anyway, the fallback is to bundle `ws` (remove it from `external`; check that the optional `require("bufferutil")` inside try/catch does not break the bundle) and record it.
- [ ] **Step 6: Probe 4, the web can import a source-consumed workspace package.** No code: confirm by reading `packages/web` that `@gcc/core` is consumed as raw `.ts` through its `"main": "src/index.ts"` and the workspace symlink, and that the same will work for `@gcc/bridge`. (The real proof is Task 2 Step 7.)
- [ ] **Step 7: Probe 5, `serveStdio` and shutdown.** Read `packages/mcp/node_modules/@modelcontextprotocol/server/dist/stdio.d.mts` (already read while writing: `serveStdio` returns `{ close() }`, stdin EOF closes the transport). Decide the shutdown hook: `process.stdin.once("end", stop)` and `once("close", stop)` in `main.ts` (works regardless of SDK internals), plus the returned handle's `close()` for `SIGINT`/`SIGTERM`. Record that it is this.
- [ ] **Step 8: Clean up and record.** Delete the scratch directory (`rm -rf /c/Users/mgiesman/scratch-gcc-live`), `git status --short` shows only `packages/mcp/package.json` and `pnpm-lock.yaml`. Commit: `chore(mcp): add ws` (message body: the probe results, versions).

**As built (Task 1).** Installed `ws` 8.23.1 and `@types/ws` 8.18.2 (no build scripts to approve). All five probes were run for real (Node 22.22.3, Windows):
- Probe 1: `import { WebSocketServer, WebSocket } from "ws"` (via `wrapper.mjs`) works under plain Node ESM; `noServer` + `handleUpgrade` works; the upgrade request carries `Origin` and `Host: 127.0.0.1:PORT`; `address()` is `127.0.0.1`; echo and clean close work.
- Probe 2: a listening `http` server keeps the process alive after stdin ends (killed by a 3 s guard). A `stop` on `process.stdin` `end`/`close` exits in under 1 s, BUT only when stdin is flowing: a bare `once("end")` on a never-read stdin never fires (the first run of the probe hung with `< /dev/null` until `process.stdin.resume()` was added). In the real server the SDK stdio transport attaches a `data` listener, so stdin flows and the hook in Task 4 fires (Task 9's spawn test must prove it end to end). Also: `server.unref()` (which Task 3 does) makes the process exit on its own too, so the explicit stop matters mainly for closing sockets cleanly.
- Probe 3: with the existing config the bundle INLINES `ws` (120 KB; the optional `bufferutil`/`utf-8-validate` requires become `throw new Error("Could not resolve ...")` inside ws's try/catch, so the fallback would also have worked). With `external: [/^@modelcontextprotocol\//, /^ws$/]` the output contains `import { WebSocketServer } from "ws"` and no `class WebSocketServer`, and runs. The plan's config change is right (Task 4 commits it).
- Probe 4: `packages/web/node_modules/@gcc/core` is a workspace symlink to the raw-TS package; `@gcc/bridge` will be linked the same way (proof in Task 2 Step 7).
- Probe 5: `stdio.mjs` registers `data`, `end` and `close` listeners on stdin; decision as in the plan: `process.stdin.once("end"|"close", stop)` in `main.ts` plus `handle.close()` for signals.

---

### Task 2: The `@gcc/bridge` package: protocol, limits, link

**Files:** create `packages/bridge/package.json`, `tsconfig.json`, `vitest.config.ts`, `src/index.ts`, `src/protocol.ts`, `src/limits.ts`, `src/link.ts`, `src/protocol.test.ts`, `src/link.test.ts`, `src/limits.test.ts`; modify `packages/web/package.json` and `packages/mcp/package.json` (workspace dependency), `pnpm-lock.yaml`.

- [ ] **Step 1: Package files** (the pattern of core; zod pinned like core; `@gcc/core` for the `Preset` type only):

```json
{
  "name": "@gcc/bridge",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "main": "src/index.ts",
  "types": "src/index.ts",
  "scripts": { "test": "vitest run", "typecheck": "tsc --noEmit -p ." },
  "dependencies": { "@gcc/core": "workspace:*", "zod": "^4.6.7" },
  "devDependencies": { "vitest": "^5.1.2" }
}
```

`tsconfig.json` and `vitest.config.ts` as core's (30 s timeout). Run `pnpm install < /dev/null`, then `pnpm --filter @gcc/web add @gcc/bridge@workspace:* < /dev/null` and `pnpm --filter @gcc/mcp add @gcc/bridge@workspace:* < /dev/null`.

- [ ] **Step 2: `src/limits.ts`** (every number in one place; the web, the server and the tests import it):

```ts
export const BRIDGE_LIMITS = Object.freeze({
  helloTimeoutMs: 5_000,
  heartbeatMs: 15_000,
  /** Server `maxPayload`: the largest frame the tab may send (a 2,000,000 byte PNG is about 2.67 MB of base64). */
  maxInboundBytes: 4 * 1024 * 1024,
  /** The longest message the server sends to the tab (a 1,000,000 character preset plus the envelope). */
  maxOutboundChars: 1_200_000,
  maxQueued: 8,
  timeoutMs: { get_state: 10_000, set_preset: 20_000, apply_edits: 20_000, screenshot: 30_000 },
  inboundMessagesPer10s: 200,
  maxPendingHellos: 8, // review fix: was 2 with a lockout (badTokensBeforeLockout, badTokenWindowMs, lockoutMs removed)
  maxHelloBytes: 1024,
  screenshot: { defaultWidth: 800, minWidth: 16, maxWidth: 1600, maxBytes: 2_000_000 },
  maxPresetChars: 1_000_000,
  maxEditsPerBatch: 100,
  /** Mutating requests the tab accepts per second. */
  tabMutationsPerSecond: 10,
  /** The web editor's grid cap (equals MAX_DIM in packages/web/src/evaluate.ts; a test in web pins it). */
  maxGridSide: 100,
  minSeed: -2_147_483_648,
  maxSeed: 2_147_483_647,
});
```

- [ ] **Step 3: `src/protocol.ts`.** Constants and schemas. Write the test first (`protocol.test.ts`: valid and invalid examples of every message; `hello` with `protocol: 2` parses but `PROTOCOL_VERSION` check is the server's job; unknown fields rejected by `z.strictObject`; `response` is a union of ok and error; error codes list pinned; close codes pinned; `METHODS` for 5c-1 is exactly `["get_state","screenshot","set_preset"]`). Implementation outline (write it out fully; shapes are what Tasks 3 to 9 import):

```ts
import { z } from "zod";
import { BRIDGE_LIMITS as L } from "./limits";

export const PROTOCOL_VERSION = 1;
export const BRIDGE_PATH = "/gcc-bridge";
export const METHODS = ["get_state", "screenshot", "set_preset"] as const; // 5c-2 adds "apply_edits"
export type Method = (typeof METHODS)[number];
export const MUTATING: ReadonlySet<Method> = new Set(["set_preset"]); // 5c-2 adds "apply_edits"

export const ERROR_CODES = ["no_tab","busy","timeout","paused","stale_revision","invalid_edit","invalid_preset","formula_error","too_large","rate_limited","unknown_method","bad_request","export_failed","internal"] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
export const CLOSE_CODES = { normal: 1000, goingAway: 1001, protocol: 4400, badToken: 4401, helloTimeout: 4408, anotherTab: 4409, renewed: 4410, tooMany: 4429 } as const;

export const helloSchema = z.strictObject({ type: z.literal("hello"), protocol: z.number().int(), token: z.string().min(1).max(200), client: z.strictObject({ app: z.literal("gcc-web"), version: z.string().max(40) }) });
export const welcomeSchema = z.strictObject({ type: z.literal("welcome"), protocol: z.literal(PROTOCOL_VERSION), server: z.strictObject({ name: z.string(), version: z.string() }), limits: z.strictObject({ screenshotMaxWidth: z.number(), screenshotMaxBytes: z.number(), maxPresetChars: z.number() }) });
export const requestSchema = z.strictObject({ type: z.literal("request"), id: z.string().max(20), method: z.string(), params: z.unknown() });
export const errorBodySchema = z.strictObject({ code: z.enum(ERROR_CODES), message: z.string().max(4000), data: z.strictObject({ currentRevision: z.number().int().optional(), retryAfterMs: z.number().optional() }).optional() });
export const responseSchema = z.union([
  z.strictObject({ type: z.literal("response"), id: z.string(), ok: z.literal(true), result: z.unknown() }),
  z.strictObject({ type: z.literal("response"), id: z.string(), ok: z.literal(false), error: errorBodySchema }),
]);
export const eventSchema = z.strictObject({ type: z.literal("event"), name: z.literal("paused"), paused: z.boolean() });

export const frameInfoSchema = z.union([
  z.strictObject({ ok: z.literal(true), cols: z.number().int(), rows: z.number().int(), cellLayers: z.number().int(), warnings: z.array(z.string()) }),
  z.strictObject({ ok: z.literal(false), error: z.string(), layerIndex: z.number().int().optional(), property: z.string().optional(), start: z.number().int().optional(), end: z.number().int().optional() }),
]);
export const stateResultSchema = z.strictObject({ revision: z.number().int().min(0), paused: z.boolean(), name: z.string().nullable(), preset: z.record(z.string(), z.unknown()).nullable(), presetErrors: z.array(z.string()), frame: frameInfoSchema, pending: z.boolean(), undoAvailable: z.boolean() });
export const screenshotParamsSchema = z.strictObject({ width: z.number().int().min(L.screenshot.minWidth).max(L.screenshot.maxWidth).optional(), transparent: z.boolean().optional() });
export const screenshotResultSchema = z.strictObject({ mimeType: z.literal("image/png"), data: z.string().max(Math.ceil((L.screenshot.maxBytes * 4) / 3) + 8), width: z.number().int(), height: z.number().int(), bytes: z.number().int().max(L.screenshot.maxBytes), revision: z.number().int() });
export const setPresetParamsSchema = z.strictObject({ preset: z.record(z.string(), z.unknown()), baseRevision: z.number().int().min(0).optional() });
export const setPresetResultSchema = z.strictObject({ revision: z.number().int(), warnings: z.array(z.string()), frame: frameInfoSchema });
// Per method: params and result schemas, so both sides validate with the same objects.
export const PARAMS: Record<Method, z.ZodType> = { get_state: z.strictObject({}), screenshot: screenshotParamsSchema, set_preset: setPresetParamsSchema };
export const RESULTS: Record<Method, z.ZodType> = { get_state: stateResultSchema, screenshot: screenshotResultSchema, set_preset: setPresetResultSchema };
```

  Export the inferred types (`StateResult`, `FrameInfo`, `ScreenshotResult`, `SetPresetResult`, `ErrorBody`, `BridgeReply<T> = { ok: true; result: T } | { ok: false; error: ErrorBody }`).

- [ ] **Step 4: `src/limits.test.ts`**: a test that pins every number above (like `limits.test.ts` of 5b) and asserts `maxPresetChars === 1_000_000`, `screenshot.maxBytes === 2_000_000`, `screenshot.maxWidth === 1600`, `defaultWidth === 800`, `minSeed/maxSeed` equal the 32-bit range. (The tests that tie them to `@gcc/mcp`'s `limits.ts` and `@gcc/node`'s `MIN_SEED`/`MAX_SEED` and `@gcc/web`'s `MAX_DIM` live in those packages, Tasks 5 and 6.)
- [ ] **Step 5: `src/link.ts` and `link.test.ts`.**

```ts
export type ParsedLink = { ok: true; port: number; token: string } | { ok: false; error: string };
/** `<webUrl without hash>#bridge=<port>&token=<token>`. webUrl is trusted (it came from the server's own configuration). */
export function buildLink(webUrl: string, port: number, token: string): string { /* new URL(webUrl); url.hash = `bridge=${port}&token=${token}`; return url.toString() */ }
/** Accepts a full URL, a '#...' fragment or the bare 'bridge=...&token=...' text; trims whitespace. */
export function parseLink(text: string): ParsedLink { /* take text after the first '#', else the text; URLSearchParams; validate port 1..65535 integer and token /^[A-Za-z0-9_-]{16,128}$/ */ }
```

  Tests: round trip for `http://localhost:5173`, a URL with a path and a query (kept) and an existing hash (replaced); parse of the full URL, of `#bridge=1&token=...`, of the bare text, with surrounding whitespace/newlines; refusals: no hash, missing token, port `0`, `65536`, `12.5`, `abc`, token too short, token with `/` or space, two `bridge` params; `parseLink` never throws and its error text never contains the token (assert `not.toContain(token)`).
- [ ] **Step 6: `src/index.ts`** re-exports everything. `pnpm --filter @gcc/bridge test < /dev/null`, `pnpm --filter @gcc/bridge typecheck < /dev/null`.
- [ ] **Step 7: Check the workspace links.** `ls packages/web/node_modules/@gcc packages/mcp/node_modules/@gcc` shows `bridge` in both. (The real proof that web and mcp can import the source-consumed package is the typecheck and test runs of Tasks 3 and 7, which are the first to import it; if either fails to resolve `@gcc/bridge`, fix the package manifest here and add an "As built" note.)
- [ ] **Step 8: Commit** (`git add packages/bridge packages/web/package.json packages/mcp/package.json pnpm-lock.yaml`): `feat(bridge): the live-link protocol, limits and link format`.

**As built (Task 2).** `packages/bridge/tsconfig.json` uses `"lib": ["ES2022", "DOM"]`, not core's `["ES2022"]`: `link.ts` uses `URL` and `URLSearchParams`, which ES2022 alone does not declare (typecheck failed with TS2552/TS2304 until DOM was added; both consumers have DOM or Node globals anyway, and the package stays free of `@types/node`). `parseLink` additionally rejects a duplicate `token` param (the plan only named duplicate `bridge`) and a port that is not `^\d{1,5}$`. The source is otherwise the plan's outline. 35 tests in 3 files. `packages/web/node_modules/@gcc/bridge` and `packages/mcp/node_modules/@gcc/bridge` exist as workspace links; the first real import from each is Task 3 / Task 7.

---

### Task 3: The MCP side listener: auth helpers and `Bridge`

**Files:** create `packages/mcp/src/bridge/auth.ts`, `auth.test.ts`, `bridge.ts`, `bridge.test.ts`, `live.ts` (the `BridgeLike` interface), `packages/mcp/src/testing/fakeTab.ts`.

- [ ] **Step 1: `auth.ts` and `auth.test.ts` (write the test first).**

```ts
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const makeToken = (): string => randomBytes(24).toString("base64url"); // 32 characters

/** Constant time, and independent of the lengths: compare the SHA-256 digests. */
export function tokensEqual(given: string, expected: string): boolean {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/** Only the loopback names with the port the listener really has (DNS rebinding defence). */
export function hostAllowed(host: string | undefined, port: number): boolean {
  return host === `127.0.0.1:${port}` || host === `localhost:${port}`;
}

/** Exact match on the normalised origin; a missing header or "null" is refused. `allowed` holds `new URL(x).origin` strings. */
export function originAllowed(origin: string | undefined, allowed: readonly string[]): boolean {
  if (origin === undefined || origin === "null") return false;
  return allowed.includes(origin);
}
export const normalizeOrigin = (url: string): string => new URL(url).origin;
```

  Tests: `makeToken` is 32 characters of base64url and two calls differ; `tokensEqual` true for equal, false for different, different length, empty, and a prefix of the right token; `hostAllowed` accepts `127.0.0.1:5000` and `localhost:5000` for port 5000 only and refuses `evil.com`, `127.0.0.1:5001`, `127.0.0.1`, `undefined`, `[::1]:5000`; `originAllowed` refuses undefined, `"null"`, `http://localhost:5173/` (trailing slash is not an origin), `http://127.0.0.1:5173` when only `http://localhost:5173` is allowed, `HTTP://LOCALHOST:5173` (headers are not case-normalised by browsers; exact match is intended), and accepts the exact string; `normalizeOrigin("http://localhost:5173/some/path?x#y")` is `http://localhost:5173`.
- [ ] **Step 2: `live.ts`**, the interface the tool handlers use (so tests use a fake, no sockets):

```ts
import type { BridgeReply, Method } from "@gcc/bridge";
export interface BridgeStatus { enabled: boolean; listening: boolean; connected: boolean; paused: boolean; port?: number; tab?: { connectedAt: string; appVersion: string } }
export interface LinkInfo { link: string; port: number; webUrl: string }
export interface BridgeLike {
  status(): BridgeStatus;
  /** Starts the listener if needed; with renew, a new token and the current tab is dropped. */
  ensureStarted(opts?: { renew?: boolean }): Promise<LinkInfo>;
  /** Never throws; `no_tab`, `busy`, `timeout` come back as `{ ok: false }`. Validates the reply against RESULTS[method]. */
  request(method: Method, params: unknown): Promise<BridgeReply<unknown>>;
}
```
- [ ] **Step 3: `bridge.ts`.** `class Bridge implements BridgeLike` with options `{ enabled, webUrl, port, allowedOrigins, appName/version, token? (tests only), log }`. Required behaviour (the test list is Step 4):
  - `ensureStarted`: creates `http.createServer((req, res) => { res.writeHead(404, { "content-type": "text/plain" }); res.end(); })`, `new WebSocketServer({ noServer: true, maxPayload: BRIDGE_LIMITS.maxInboundBytes, perMessageDeflate: false })`, listens on `127.0.0.1` and the configured port, `unref()`s the http server, stores the port, builds the link with `buildLink`. A second call returns the same link; `renew: true` makes a new token, closes the current tab with 4410, returns the new link. `enabled: false` makes `ensureStarted` reject with a `LiveDisabledError` the tool handler maps to the "switched off" message.
  - `upgrade` handler, in this order, each failure `socket.write("HTTP/1.1 <status> <text>\r\nConnection: close\r\nContent-Length: 0\r\n\r\n"); socket.destroy()` with NO logging of headers, URL or body: 403 on `hostAllowed` false; 403 on `originAllowed` false; 404 on a path other than `BRIDGE_PATH`; else (when `maxPendingHellos` unauthenticated sockets exist the oldest is closed with 4408 first) `wss.handleUpgrade`.
  - New socket: `authed = false`; a 5 s timer closes with 4408; text frames only (binary: close 4400); per socket an inbound counter (more than 200 per 10 s: close 4429). First message must be a valid `hello` (else 4400). `protocol !== 1`: 4400 with reason "protocol N is not supported". Token wrong: close 4401 (the socket is marked closing and nothing more from it is read; no lockout). Token right but a tab is already authed: close 4409. Else it becomes `current`, the pending-hello slot is released, `welcome` is sent, the status event is logged to stderr ("tab connected", no details).
  - Authenticated messages: `response` (validated; unknown id ignored), `event` `paused` (updates status), anything else or malformed closes with 4400.
  - `request(method, params)`: no tab: `{ ok: false, error: { code: "no_tab", ... } }`; validates `params` against `PARAMS[method]` (a programming error is `bad_request`); queue with one in flight and at most `maxQueued` waiting (`busy`); message length check against `maxOutboundChars` (`too_large`); per-method timeout (`timeout`, late reply ignored); on tab disconnect all in-flight and queued requests resolve `{ ok: false, error: no_tab }`; a successful reply is validated against `RESULTS[method]`, a reply that fails validation is `{ ok: false, error: { code: "internal", message: "The tab sent a reply the server does not understand." } }` (the content is not logged).
  - Heartbeat: `setInterval(heartbeatMs)` (unref'd) pings the current tab; a tab that did not answer the previous ping is `terminate()`d at the next tick (about 30 s; review fix: it was two missed pongs, about 45 s).
  - `stop()`: clears timers, rejects the queue, closes every socket with 1001, closes `wss` and the http server (`closeAllConnections()` too), resolves when done or after 2 s. Idempotent.
  - Logging only through the injected `log` (stderr): `listening on 127.0.0.1:PORT`, `tab connected`, `tab disconnected (code)`, `refused (reason class)`, request method and duration. NEVER the token, the link, a preset or a frame body. `status().port` is exposed; the link is returned only to `ensureStarted`.
- [ ] **Step 4: `fakeTab.ts`** (tests only; excluded from the hygiene grep like the rest of `testing/`): a `FakeTab` class over a `ws` client: `connect({ url, origin, token, protocol? })` resolving with the close code or the welcome message, `onRequest(method, handler)` for scripted replies (default replies built from canned values; `screenshot` renders a real PNG through `renderPresetToPng` from `@gcc/node`), `send(raw)` for malformed frames, `sendEvent`, `closeCode()`, `received()` (list of requests seen).
- [ ] **Step 5: `bridge.test.ts`** (real sockets on `127.0.0.1` port 0, one `Bridge` per test, `afterEach` stops it; every test waits on events, not sleeps). Cases:
  1. binds loopback: `server.address()` is `127.0.0.1` (via a `bridge.address()` test accessor).
  2. happy path: hello with the right token, origin and protocol gets `welcome` with the limits; `request("get_state", {})` reaches the fake tab and its reply comes back validated.
  3. wrong token: closed with 4401; the request path still says `no_tab`.
  4. wrong origin (`http://evil.example`), missing origin, `null` origin: the upgrade is refused (`ws` client emits an unexpected-response with 403), and NO `welcome`.
  5. wrong Host header (client sets `Host: evil.example`): 403.
  6. wrong path: 404.
  7. no hello within 5 s: closed 4408 (use an injectable `helloTimeoutMs` of 100 ms).
  8. `protocol: 2`: 4400. Binary frame: 4400. Non-JSON: 4400. A `hello` with an extra field: 4400.
  9. second tab with the right token: closed 4409, first tab unaffected and still answers requests; second tab with a WRONG token gets 4401, not 4409 (no information leak).
  10. after the first tab closes, a new tab can connect; pending requests resolved with `no_tab`.
  11. (replaced in the review fixes) many wrong tokens never stop the right one from connecting; a flood of idle sockets evicts the oldest instead of refusing; one failed hello closes the socket and later hellos in the same burst are not processed; a first frame over 1 KB closes with 1009.
  12. `request` times out with `timeout` when the tab never answers (injectable timeouts), and a late reply with that id is ignored (no crash, next request fine).
  13. queue: with one request in flight, 8 more queue and the 10th resolves `busy`.
  14. reply validation: a `get_state` reply with a wrong shape yields `internal`; a `screenshot` reply with 3 MB of `data` is refused (schema max) and the socket survives.
  15. a frame larger than `maxInboundBytes` makes `ws` close the socket with 1009; the bridge stays up.
  16. a message flood (201 in 10 s) closes with 4429.
  17. `renew: true`: the old token no longer works, the connected tab is closed with 4410, the new link works.
  18. heartbeat: a client that does not answer pings (`autoPong: false` in the fake) is terminated at the second tick (injectable `heartbeatMs`).
  19. `stop()` closes the tab with 1001, the port is free afterwards (a new listener can bind it), and a second `stop()` is fine.
  20. `enabled: false`: `ensureStarted` rejects with `LiveDisabledError` and nothing listens.
  21. logs: capture the injected `log`; run a full session (including a wrong token); assert no logged line contains the token, the link, `"preset"` content or the string `Origin`/`Host` header values.
- [ ] **Step 6: Mutation checks** (break, see the named test fail, restore): `tokensEqual` always returns true (cases 3, 9 fail); remove the `originAllowed` check (case 4); remove the `hostAllowed` check (case 5); skip the "already authed" check (case 9); bind to `0.0.0.0`/no host (case 1); remove the pong termination (case 18); log the token (case 21); drop `maxPayload` (case 15). Record in the commit body.
- [ ] **Step 7: Commit**: `feat(mcp): the live-link listener (auth, single tab, requests) with tests`.

**As built (Task 3).** 41 tests (7 in `auth.test.ts`, 34 in `bridge.test.ts`; the plan's 21 cases plus: plain HTTP gets 404 with an empty body, `localhost:PORT` Host accepted, 503 for a third socket without a hello, lockout window not tripped by spread-out failures, in-order queue, `bad_request`, `too_large`, error passthrough, unknown response id ignored, `paused` event, malformed message after the hello). Differences from the outline: (1) `BridgeOptions` has no `token` option (tests read the token from the link with `parseLink`); it has an injectable `now` instead, so the lockout test advances a fake clock instead of sleeping; also `helloTimeoutMs`, `heartbeatMs`, `lockoutMs`, `timeoutMs`. (2) The heartbeat terminates after TWO unanswered pings, as the design section says ("two missed pongs"), not after one as Step 3 says; the heartbeat test uses 150 ms intervals so a slow machine cannot drop the well-behaved tab. (3) `LiveDisabledError` lives in `live.ts` next to `BridgeLike`. (4) A socket the server closes is terminated after 2 s if the peer never answers the close frame. (5) The flood limit counts per 10 s window with a counter (not a sliding window). Disconnects are awaited with a polling `until(...)` (condition, 10 s deadline), never a fixed sleep. `fakeTab.ts` is in `src/testing/` (excluded from the hygiene greps). Mutation checks: all ten (the plan's eight, plus rate limit and lockout removed) were run and caught; see the commit body.

---

### Task 4: Configuration, lazy start, shutdown, bundle

**Files:** modify `packages/mcp/src/config.ts`, `config.test.ts`, `main.ts`, `server.ts` (signature only), `vite.build.config.ts`, `src/mcp.spawn.test.ts` (a small shutdown test is in Task 9, the build assertion here).

- [ ] **Step 1: Config tests first** (add to `config.test.ts`; update the existing `toEqual` expectations to include `live`): `Config` gains `live: { enabled: boolean; webUrl: string; port: number; allowedOrigins: string[] }`. Cases: defaults (`enabled: true`, `webUrl: "http://localhost:5173/"` (the `new URL(raw).toString()` form, applied to every source), `port: 0`, `allowedOrigins: ["http://localhost:5173"]`); `--web-url` and `GCC_WEB_URL` (argument wins, empty counts as unset); the allowed origin follows the web URL's origin; a `--web-url` that is not `http:` or `https:`, has credentials, or does not parse is an error naming the source; `--bridge-port 0`, `5000`, `65535` ok, `65536`, `-1`, `abc`, `1.5` errors; `GCC_BRIDGE_PORT` the same; `--allow-origin http://127.0.0.1:5173` adds a normalised origin (repeatable), `GCC_BRIDGE_ORIGINS=a,b` too, a value that is not an origin (`foo`, `*`) is an error (no wildcards); `--no-live` sets `enabled: false`; `USAGE` documents every new option (a test greps for each flag).
- [ ] **Step 2: Implement** in `config.ts` with the same style (`parseArgs` options `web-url`, `bridge-port` (string, parsed), `allow-origin` (`multiple: true`), `no-live` boolean; env `GCC_WEB_URL`, `GCC_BRIDGE_PORT`, `GCC_BRIDGE_ORIGINS`). Update `USAGE`.
- [ ] **Step 3: `main.ts`.** Create the bridge once per process (outside the `serveStdio` factory, which may run more than once): `const bridge = new Bridge({ ...config.live, version: VERSION, log })`; `serveStdio(() => createServer(parsed.config, { bridge }))`; shutdown: `const stop = () => void bridge.stop(); process.stdin.once("end", stop); process.stdin.once("close", stop);` and for `SIGINT`/`SIGTERM` call `handle.close()` then `bridge.stop()`. The ready log line adds `live link is on (starts when asked)` or `off (--no-live)`. `server.ts`: `createServer(config, deps: { bridge: BridgeLike })` (existing tests that call `createServer(config)` get a default disabled bridge: make `deps` optional and default to a `Bridge` with `enabled: false` so the 5b tests are unchanged).
- [ ] **Step 4: Bundle.** `vite.build.config.ts`: `external: [/^@modelcontextprotocol\//, /^ws$/]`. Build, then assert (add to `mcp.spawn.test.ts`' first bundle test) the file contains `from "ws"` and not the text `class WebSocketServer`.
- [ ] **Step 5: Hygiene test update** in `server.test.ts`: the three greps already cover `src/bridge/*`; add a fourth: no source file other than `bridge/bridge.ts` imports `ws` (one module owns the listener), and no source file in `bridge/` contains the strings `console.` or `process.stdout`.
- [ ] **Step 6: Run** `pnpm --filter @gcc/mcp test < /dev/null`: 133 existing tests (with the updated config expectations) still pass; `pnpm --filter @gcc/mcp typecheck`.
- [ ] **Step 7: Commit**: `feat(mcp): live-link options, process-level bridge and clean shutdown`.

**As built (Task 4).** (1) The shutdown wiring is in its own module `src/shutdown.ts` (`installShutdown({ stdin, proc, bridge, handle, reraise })`, returns an uninstall function) so it can be tested; `main.ts` calls it. Signals use `once` and, after `handle.close()` and `bridge.stop()`, `reraise` gives the signal back with `process.kill(process.pid, signal)`: adding a listener removes Node's default exit, and this restores it without `process.exit` (which the hygiene test reserves for `mcp.ts`). The signal path cannot be tested with a real child on Windows (`kill` terminates without running handlers); it is covered with a fake process emitter. (2) `shutdown.test.ts` proves the hooks with a REAL `Bridge` and a connected fake tab (closed with 1001, port freed), one test per event (`end`, `close`; each on a bare `EventEmitter`, because a `PassThrough` emits both and would hide a missing hook; found by mutation) and one with a real flowing stream. (3) A spawn test that starts the listener in the built bundle and closes stdin needs a tool that starts the listener: `live_connect_link` does not exist until Task 5, so that end-to-end test is written in Task 5 (the plan's Task 9 spawn test also covers it). Task 4's spawn tests check the bundle keeps `ws` external, the ready line says the live link is on or off, no port is opened before it is asked, and the process exits 0 when stdin closes. (4) `parseConfig`'s allowed-origin list: `--allow-origin` wins over `GCC_BRIDGE_ORIGINS` as a whole (like the other options), not a union. (5) `createServer(config, deps = {})` with `deps.bridge?: BridgeLike`; without one it builds a switched-off `Bridge` (unused until Task 5). `DEFAULT_WEB_URL` is exported from `config.ts`.

---

### Task 5: The 5c-1 MCP tools

**Files:** create `packages/mcp/src/tools/live.ts`, `live.test.ts`; modify `server.ts`, `limits.ts`, `src/mcp.spawn.test.ts` (tool list), `src/server.test.ts` if needed.

- [ ] **Step 1: `live.test.ts` first**, with a `FakeBridge implements BridgeLike` (scripted `status()`, `ensureStarted()`, `request()`); no sockets. Cases per handler:
  - `handleConnectLink({renew?})`: starts the bridge (the fake records the call), result text contains the link, one sentence on what to tell the user ("open this link in your browser, then press Connect in the Agent panel; nothing connects until they do"), whether a tab is connected and whether it is paused; `structuredContent` `{ link, port, webUrl, connected, paused, listening }`; `renew: true` passes through and the text says the old link no longer works and the connected tab was disconnected; a `LiveDisabledError` becomes the "switched off (--no-live)" `isError`.
  - Not connected (`request` returns `no_tab`): `live_get_state`, `live_screenshot`, `live_set_preset` return `isError` with the exact sentence from the design ("No browser tab is connected to the agent link. Call live_connect_link, ...").
  - `handleLiveState`: text contains the revision, "paused" status, the formula error with BOTH indices when `frame.ok` is false ("layer index 0 (layer 1 in the app), property size: ..., characters 6-10"), the preset JSON (pretty), and the reminder "pass revision N as baseRevision to live_set_preset"; `structuredContent` equals the reply; a reply whose preset JSON would exceed `MCP_MAX_PRESET_CHARS` is `isError` (too large). `preset: null` with `presetErrors` prints the errors and says the user is probably editing; not `isError`.
  - `handleLiveScreenshot`: returns an image block (base64 unchanged) then a text block (width x height, bytes, revision); `structuredContent` without `data`; a reply whose bytes are not a PNG, or whose IHDR width/height differs from the claim, or whose decoded length differs from `bytes`, is `isError` ("the tab sent an image that is not a valid PNG"); `formula_error`, `too_large`, `paused`-irrelevant, `timeout` error codes map to one plain sentence each with the remedy (`timeout`: "the tab did not answer in time; the page may be busy or in a background tab; try again").
  - `handleLiveSetPreset`: source via `resolvePresetSource` (preset object, preset string, shipped name; neither/both are `isError` before any request is sent: assert the fake saw no request), sends `{ preset, baseRevision }`; maps `stale_revision` to a text that says the scene changed (revision N now), and includes nothing else; `paused` ("the user has paused agent control; ask them to press Resume"); `invalid_preset` prints the tab's errors; success text: new revision, warnings, and the formula error if the pushed preset has one ("applied, but ...").
  - Every error text for a `BridgeReply` code is covered by one table-driven test `describeBridgeError(code, message)`.
- [ ] **Step 2: Implement `tools/live.ts`** (no SDK imports, plain args plus `{ bridge, config }`). `limits.ts`: re-export the screenshot numbers from `BRIDGE_LIMITS`; `limits.test.ts` gains: `BRIDGE_LIMITS.screenshot.maxWidth === MCP_MAX_WIDTH`, `.defaultWidth === MCP_DEFAULT_WIDTH`, `.maxBytes === MCP_MAX_PNG_BYTES`, `BRIDGE_LIMITS.maxPresetChars === MCP_MAX_PRESET_CHARS`, `minSeed/maxSeed` equal `@gcc/node`'s `MIN_SEED/MAX_SEED` (drift guards).
- [ ] **Step 3: Register in `server.ts`** (after the seven; same `guarded` wrapper): `live_connect_link` (`{ renew?: boolean }`), `live_get_state` (`{}`), `live_screenshot` (`{ width?: int 16..1600, transparent?: boolean }`), `live_set_preset` (`...presetSourceShape, baseRevision?: int >= 0`). Descriptions (write them with the same care as 5b's; keep each under about 900 characters, the formula guide is NOT repeated: point at `get_formula_reference`): what the tool does; "the user is watching the same scene: say what you are about to change"; `layer` indices are 0-based in JSON while the app says "layer 1"; "pass the revision from live_get_state as baseRevision so you never overwrite something the user just typed"; "if no tab is connected call live_connect_link first". Add one sentence to `INSTRUCTIONS`: "Live link: live_connect_link gives a link the user opens to connect their browser tab; then live_get_state, live_screenshot, live_set_preset (and live_apply_edits for small changes) work on what they see."
- [ ] **Step 4: Pinned tool list.** In `mcp.spawn.test.ts` the exact-list test changes from seven to eleven (names sorted: the seven plus `live_connect_link`, `live_get_state`, `live_screenshot`, `live_set_preset`), annotations asserted (`live_get_state` and `live_screenshot` read-only; `live_set_preset` destructive; `live_connect_link` not read-only); every tool still has a description and every input property a description. Rename the test title.
- [ ] **Step 5: Run** the mcp tests and typecheck. `tools/list` size: record the new byte count (5b: 14,208 bytes for seven tools); if the four descriptions add more than about 4 KB, shorten.
- [ ] **Step 6: Commit**: `feat(mcp): live_connect_link, live_get_state, live_screenshot and live_set_preset tools`.

**As built (Task 5).** 35 tests in `tools/live.test.ts` (handlers take `(args, { bridge })`; `describeBridgeError(error)` takes the whole error body, `NO_TAB_TEXT` and `LIVE_OFF_TEXT` are exported). Handlers check `status().enabled` before any request, so a switched-off server answers the "switched off" text (not "no tab") and sends nothing. `limits.ts` is not changed: the drift guards in `live.test.ts` tie `BRIDGE_LIMITS` to the MCP constants and to `@gcc/node`'s seed range. The `INSTRUCTIONS` sentence omits the parenthetical about `live_apply_edits` (the tool does not exist until 5c-2; Task 12 adds it back). `live_screenshot` has `idempotentHint: true` like the 5b read tools. `tools/list` is now 19,943 bytes (5b: 14,208): +5.7 KB, above the plan's 4 KB guide (four descriptions plus output schemas); left as is, trimming is a wording decision for the controller. End-to-end spawn test (the one Task 4 could not write) is in `mcp.spawn.test.ts`: it starts the listener through `live_connect_link` on the built bundle, connects a `FakeTab`, runs `live_get_state` through the real socket, closes stdin and asserts the tab saw close code 1001, the process exits 0, the port can be bound again and stdout is JSON-RPC only; a second test covers `--no-live`. Mutation checks: removing the stdin `end`/`close` hooks in `shutdown.ts` made the spawn test hang until its 30 s timeout (a connected socket keeps the process alive); dropping the PNG header comparison in `validPng` failed the "refuses bytes that are not a PNG" test. Both restored.

---

### Task 6: Web state: revision, agent preset, undo

**Files:** modify `packages/web/src/state/editorState.ts`, `editorState.test.ts`.

- [ ] **Step 1: Tests first** (new `describe("agent actions")` blocks; existing tests must pass unchanged, check that none compares a whole state with `toEqual`; if one does, extend it with the three new fields and write an "As built" note):
  - `initialState()` has `revision: 0`, `agentUndo: null`, `agentOutcome: null`.
  - revision: bumps by exactly 1 for `setSeed` to a new value, `setFormula`, `addLayer`, `loadPreset`; does NOT change for `selectLayer`, for `setSeed` to the same number, for an action that is ignored (`removeLayer` out of range); `updateSlider` that is ignored by `applySliderPatch` returns a new `sliders` array (it maps), so it DOES bump: assert and note that no-op slider patches count as changes (documented).
  - `applyAgentPreset`: result equals the state `loadPreset` would produce, plus `agentOutcome { requestId, ok: true, warnings: [] }`, `agentUndo { before: <content before>, afterRevision: revision }`, `revision` bumped once; ids continue from `nextId`; `selected` 0; `loadCount` bumped.
  - clamping: a preset with 150 cols gives `colsText: "100"` and outcome warnings `["The editor shows grids up to 100 x 100, so the grid is drawn at that size."]`.
  - stale: `baseRevision` different from `revision` returns a state with the SAME content refs (`toBe`), unchanged `revision` and `agentUndo`, `agentOutcome { ok: false, code: "stale_revision", currentRevision, errors: [...] }`; matching `baseRevision` applies; omitted applies.
  - undo coalescing: apply A (undo.before = S0), apply B with nothing between (undo.before still S0); `undoAgent` restores S0's content fields, clears `agentUndo`, bumps `revision` and `loadCount`, keeps `nextId`; a user `setSeed` between A and B makes B's `before` the post-user state; a user `setSeed` after A makes `undoAgent` a no-op (returns the same state).
  - `undoAgent` with no undo: same state object.
  - purity: the same state and action twice give deep-equal results; the input state is not mutated (freeze it).
  - Invariant: after any agent action that changed content, `agentUndo.afterRevision === revision`.
- [ ] **Step 2: Implement.** Keep the existing `reducer` body as `step(state, action)` for the existing actions (rename, export `step` for 5c-2), add the three fields to `EditorState` and `initialState`'s literal, and:

```ts
const CONTENT = ["gridKind", "colsText", "rowsText", "seed", "background", "layers", "sliders"] as const;
export type Content = Pick<EditorState, (typeof CONTENT)[number]>;
const pickContent = (s: EditorState): Content => ({ gridKind: s.gridKind, colsText: s.colsText, rowsText: s.rowsText, seed: s.seed, background: s.background, layers: s.layers, sliders: s.sliders });
const contentChanged = (a: EditorState, b: EditorState) => CONTENT.some((k) => a[k] !== b[k]);

export interface AgentUndo { before: Content; afterRevision: number }
export type AgentOutcome =
  | { requestId: string; ok: true; applied: number; warnings: string[] }
  | { requestId: string; ok: false; code: "stale_revision" | "invalid_edit" | "invalid_preset"; errors: { index?: number; message: string }[]; currentRevision: number };

export function reducer(state: EditorState, action: Action): EditorState {
  const stepped = reduceOne(state, action);
  if (!contentChanged(state, stepped)) return stepped;
  return { ...stepped, revision: state.revision + 1 };
}
// reduceOne: agent actions here, everything else -> step(). applyAgentPreset:
//   stale check -> outcome(!ok); else next = step(state, { type: "loadPreset", preset });
//   before = state.agentUndo?.afterRevision === state.revision ? state.agentUndo.before : pickContent(state);
//   return { ...next, agentOutcome: { requestId, ok: true, applied: 1, warnings }, agentUndo: { before, afterRevision: state.revision + 1 } };
```
  (`afterRevision: state.revision + 1` is right because a `loadPreset` always creates new `layers`/`sliders` arrays, hence `contentChanged` is true and the wrapper bumps by one; the invariant test proves it. If a pushed preset were identical by reference, which cannot happen, the invariant test would catch it.) `undoAgent`: guard on `agentUndo && afterRevision === revision`; return `{ ...state, ...agentUndo.before, selected: clamp(state.selected), loadCount: state.loadCount + 1, agentUndo: null }`.
- [ ] **Step 3: Run** `pnpm --filter @gcc/web test < /dev/null` (377 + new), typecheck.
- [ ] **Step 4: Mutation checks:** make the stale check always pass (stale test fails); make `undoAgent` ignore `afterRevision` (the user-edit-invalidates test fails); make coalescing always take a fresh snapshot (the coalescing test fails).
- [ ] **Step 5: Commit**: `feat(web): revision counter, agent preset action and one-level agent undo in the reducer`.

**As built (Task 6).** As planned, with these details. `initialState` calls `step` (not the wrapper) so its revision is 0, not 1. `step` takes a `StepAction` (every action except the two agent ones) and `reduceOne` routes the agent actions. No existing test needed a change (none compared a whole state). 16 new tests (web 377 -> 393). The stale outcome has one error entry ("The scene is at revision N, not M."); `applied` is 1. The `undoAgent` guard and the coalescing rule are exactly the plan's. Mutation checks: stale check always passing failed "with a stale baseRevision changes nothing but the outcome"; `undoAgent` ignoring `afterRevision` failed "is a no-op once the user has edited after the push"; a fresh snapshot every time failed "coalesces consecutive agent pushes". All restored.

---

### Task 7: Web bridge client, handlers and hook

**Files:** create `packages/web/src/bridge/base64.ts`, `client.ts`, `handlers.ts`, `useAgentBridge.ts`, their tests, `packages/web/src/test/fakeSocket.ts`.

- [ ] **Step 1: `base64.ts`**: `blobToBase64(blob): Promise<string>` using `FileReader.readAsDataURL` and stripping the `data:...;base64,` prefix (the same FileReader approach as `files.ts`, works in jsdom). Test with a small blob and an empty blob.
- [ ] **Step 2: `fakeSocket.ts`**: a class implementing the subset of `WebSocket` the client uses (`url`, `readyState`, `send`, `close(code, reason)`, `onopen/onmessage/onclose/onerror`), recording `instances`, with helpers `open()`, `receive(obj | string)`, `serverClose(code)`; resets in the test setup `afterEach`.
- [ ] **Step 3: `client.ts` + test (first).** `createBridgeClient({ port, token, createSocket = (url) => new WebSocket(url), handler, onState, version })` returns `{ connect(), disconnect(), state() }`. `onState` receives `{ phase: "idle" | "connecting" | "connected" | "closed", reason?: CloseReason }` with `CloseReason = "unreachable" | "bad-token" | "another-tab" | "renewed" | "protocol" | "server-gone" | "user"`. Behaviour: URL is built ONLY as `ws://127.0.0.1:${port}${BRIDGE_PATH}` (test: no host from input; a port string with `@evil` is impossible because `parseLink` made it an integer, and the client asserts `Number.isInteger`); on open sends `hello` with the token; waits at most 5 s for `welcome` (else closed `unreachable`); after `welcome` is `connected`; messages longer than `maxOutboundChars` are dropped and the socket closed with 4400 before parsing; each `request` is validated (`requestSchema`, then `PARAMS[method]`; unknown method answers `unknown_method`, invalid params `bad_request`), run through `handler(method, params)` SEQUENTIALLY (a promise chain), the reply sent as `response` (a thrown `BridgeFailure(code, message, data?)` becomes an error reply, any other throw becomes `internal` with a generic message); close codes map to reasons (4401 bad-token, 4409 another-tab, 4410 renewed, 4400 protocol, 1006 before welcome unreachable, 1001/1006 after welcome server-gone); NO reconnect logic (the next connection is the user's explicit act: `connect()` on a closed client creates a fresh socket); `disconnect()` closes with 1000 reason "user". Tests: each bullet above with the fake socket; the token appears in exactly one sent message (the hello) and never in the URL (assert on `socket.url`); `connect()` twice does not open two sockets; requests arriving back to back are handled in order even if the first handler is slower.
- [ ] **Step 4: `handlers.ts` + test (first).** `createHandlers(api)` returns `(method, params) => Promise<unknown>`, with `api`:

```ts
interface BridgeApi {
  /** The committed editor state and derived values, as of now. */
  snapshot(): { state: EditorState; input: FrameInput; result: FrameResult; pending: boolean; name: string };
  paused(): boolean;
  /** Dispatch an agent action and resolve with the reducer's outcome for that request id. */
  runAgent(action: AgentAction): Promise<AgentOutcome>;
  now(): number;
  createCanvas?: () => HTMLCanvasElement;
}
```
  Methods: `get_state` builds the `StateResult` (`toPreset(input, name.trim() || undefined)`; `frameInfo(frameForExport(input, result, pending))`); `screenshot`: refuses with `formula_error` when the current frame is an error (message = the error text), calls `renderPng(frame, { widthPx: width ?? 800, transparent: !!transparent }, createCanvas)`, maps `ExportError` to `export_failed`, refuses a blob over `screenshot.maxBytes` with `too_large` ("The picture is N bytes; the limit is 2,000,000. Ask for a smaller width."), returns the `ScreenshotResult` with `revision`; `set_preset`: `paused` check first, mutation rate limit (`tabMutationsPerSecond`, sliding window with `api.now()`), `parsePreset(params.preset)` (errors become `invalid_preset` with the list and NOTHING is dispatched), JSON text length check against `maxPresetChars`, then `runAgent({ type: "applyAgentPreset", requestId, preset, baseRevision })`, map the outcome (`stale_revision` carries `currentRevision` in `data`), and on success reply with the new revision, warnings and `frameInfo` of the CURRENT input (`computeFrame` through `frameForExport` with pending forced true, i.e. evaluated now). Tests (jsdom, fake canvas from `test/setup.ts`; `renderPng` is exercised with the fake canvas's `toBlob`; use the existing `ExportPanel` tests as the model for the canvas stub): get_state for a valid scene, for a broken-formula scene (frame not ok with layerIndex 0 and property), for empty columns text (preset null, presetErrors), `pending` true case evaluates the current input (stale `result` in, current error out, as `frameForExport.test.ts` does); screenshot default width 800 and clamp rules come from the schema (the client already validated), `formula_error` case, `too_large` with a fake blob of 2,000,001 bytes, `export_failed`; set_preset: invalid preset dispatches nothing (the `runAgent` spy is not called), valid dispatches once with the parsed preset, paused refuses with `paused` and dispatches nothing, rate limit refuses the 11th call within one second and accepts again after the window, stale outcome maps to `stale_revision` with `currentRevision`; also: a `get_state` while paused still works; `BRIDGE_LIMITS.maxGridSide === MAX_DIM` pin.
- [ ] **Step 5: `useAgentBridge.ts` + test.** The hook owns: the `client` (created on Connect, never in an effect), `status`, `paused` (ref plus state, reported with a `paused` event when it changes while connected and right after `welcome`), refs to the latest `state`, `input`, `result`, `pending`, `name` updated in `useLayoutEffect`, the waiter map (`requestId` to resolver) resolved in a `useEffect` on `state.agentOutcome`, a safety timeout of 5 s per waiter (resolves with an internal failure), request id generation (`a1, a2, ...`), `lastActivity` (`{ summary, at }` from the last applied request), `undo()` (dispatches `undoAgent`), `canUndo` (`state.agentUndo?.afterRevision === state.revision`), `connect({ port, token })`, `disconnect()`, unmount cleanup (`client.disconnect()`). It takes `{ state, dispatch, result, pending, name }` and the injectable `createSocket`. Tests with `renderHook` and the fake socket: no socket is created until `connect` is called (assert `instances.length === 0` after mount, also in `<StrictMode>`); the full flow: connect, `welcome`, a `set_preset` request dispatches, the reply is sent after the state commits and contains the new revision; two requests in order; unmount closes the socket; pause sets the flag and sends the event; a request while paused is refused and the reducer was not called (spy on `dispatch`); `disconnect()` resets status; after a server close the status shows the reason and a new `connect()` works.
- [ ] **Step 6: Run** web tests and typecheck. **Mutation checks:** `parsePreset` skipped in `set_preset` (the invalid test fails), pause check removed (paused test fails), rate limit removed, token added to the socket URL (client test fails), the client reconnecting automatically after close (the no-reconnect test fails), socket created in an effect on mount (the no-socket test fails).
- [ ] **Step 7: Commit**: `feat(web): bridge client, handlers (state, screenshot, set preset) and the useAgentBridge hook`.

**As built (Task 7).** 80 new web tests (393 -> 473): base64 3, client 31, handlers 31, hook 15 (+ `fakeSocket.ts`, reset in `test/setup.ts`). Verified: jsdom has a working `FileReader.readAsDataURL`, so `blobToBase64` needs no workaround; `canvas.toBlob` is the fake from `test/fakeCanvas.ts` (its blob is text, not a real PNG, so handler tests check the base64 round trip, not PNG validity; the server's `readPngHeader` check is covered in Task 5). Differences from the outline: (1) `BridgeApi.runAgent` takes the action WITHOUT `requestId` (type `AgentRequest`); the hook adds `a1, a2, ...`. (2) The hook calls `useFrameInput(state)` itself, so its options are `{ state, dispatch, result, pending, name, createSocket? }` as the plan says for App. (3) The client has `sendPaused(paused)` (used by the hook for the `paused` event) and rejects an invalid port at creation. A hello that gets no welcome in 5 s closes with 1000 and reason `unreachable`. (4) The pause resets to false whenever the connection closes (a hidden paused flag on a later connection would be a trap). The `paused` event is sent after the welcome only when paused is true. (5) The check order in `set_preset` is: paused, rate limit (counts every attempt that gets past the pause check, including invalid ones), size (`maxPresetChars` on the JSON text), `parsePreset`, dispatch. (6) **Fix in Task 6 code:** `editorState.ts` built its grid-clamp warning in a module-level constant from `MAX_DIM`, but `evaluate.ts` and `editorState.ts` import each other, so when `evaluate` was imported first the text read "up to undefined x undefined". It is now a function evaluated when needed (the handler test imports `evaluate` first and caught it). (7) `set_preset` replies with the CURRENT input evaluated now (`frameForExport(..., pending = true)`), as designed, so each `set_preset` costs one extra evaluation. Mutation checks, all run for real and caught: `parsePreset` skipped (1 test failed), pause check removed (2), rate limit removed (1), token added to the socket URL (1), automatic reconnect after a close (4), socket created in an effect on mount (5). All restored.

---

### Task 8: Web UI: the Agent panel, the badge and App wiring

**Files:** create `packages/web/src/components/AgentPanel.tsx`, `AgentPanel.test.tsx`, `AgentBadge.tsx`, `AgentBadge.test.tsx`; modify `App.tsx`, `App.test.tsx` (new `agent.test.tsx` if cleaner).

- [ ] **Step 1: `AgentPanel` tests first.** Props: `{ bridge: AgentBridge (the hook's return), initialLink }`. Cases: renders the heading "Agent link" and the explanation ("An agent can read this scene, take pictures of it and change it while you watch. You can pause, disconnect and undo at any time. Nothing connects until you press Connect."); Connect is disabled until a link is known; pasting a link (full URL, fragment only) enables it and Connect calls `bridge.connect({ port, token })` and clears the input; a link that is not valid shows the `parseLink` error and never echoes the token; with `initialLink` (from the address bar) shows "A link from an agent is ready (port N)." and no token text anywhere in the DOM (`container.textContent` does not contain the token); status messages for each `CloseReason` with the remedy ("The token was refused: the link is from another run of the agent server or was renewed. Ask the agent for a new link.", "Another tab is already connected to the agent. Disconnect it there first.", "Could not reach the agent server on port N. Is it running, and is the link from this session? If the link was made for a different address, this page's address (`location.origin`) must be the one the server was started with (--web-url).", ...); the connecting phase shows "Connecting..." and disables Connect; `aria-live="polite"` message element; label associations (`getByLabelText("Link from the agent")`).
- [ ] **Step 2: `AgentBadge` tests first.** Renders nothing when idle/closed; when connected shows "Agent connected" with Pause, Disconnect; when paused "Agent connected (paused)" and the button reads Resume; Pause toggles `bridge.setPaused`; Disconnect calls `bridge.disconnect`; "Undo agent changes" appears only when `canUndo` and calls `bridge.undo`; last activity line; keyboard operable (buttons); no `role="status"`.
- [ ] **Step 3: Implement both** (Tailwind classes copied from `PresetsPanel`: `btn`, `box`). `App.tsx`: `const bridge = useAgentBridge({ state, dispatch, result, pending, name })`; link from the address bar: `const [initialLink] = useState(() => readHashLink())` where `readHashLink` uses `parseLink(location.hash)` only when the hash starts with `#bridge=`; one `useEffect(() => { if (location.hash.startsWith("#bridge=")) history.replaceState(null, "", location.pathname + location.search); }, [])` (idempotent, so StrictMode-safe). The badge goes inside `<main>` between the canvas and the status bar; the panel goes first in the `<aside>`. A refused/unusable hash (parse error) is shown by the panel as an error and also stripped.
- [ ] **Step 4: App-level tests** (`App.agent.test.tsx`, injected `createSocket` through a new optional `App` prop `bridgeSocket?` mirroring `store`/`exportStorage` injection, and `location.hash` set via `window.history.replaceState` before render): (a) with a link in the hash, after mount NO socket exists, the hash is gone, and the panel says a link is ready; (b) clicking Connect creates exactly one socket to `ws://127.0.0.1:PORT/gcc-bridge`, the hello is sent, after `welcome` the badge shows; (c) a `set_preset` request with a shipped preset's JSON changes the canvas draw (fake canvas call log differs) and the Seed field and the layer tab count show the pushed values; (d) Undo agent changes puts the previous scene back and the badge button disappears; typing in the Seed field after the push removes the Undo button; (e) paused: a `set_preset` request gets an error reply and the scene is unchanged; (f) Disconnect closes the socket with 1000 and the badge disappears; (g) the token appears nowhere in `localStorage` (loop over keys and values) and not in `document.body.textContent`; (h) saved presets store untouched after a push (`gcc.presets.v1` unchanged), the draft is written like for an edit (advance the autosave timer).
- [ ] **Step 5: Run** all web tests and typecheck; existing 377 plus new pass. Mutation check: write the token into the status message (test g fails).
- [ ] **Step 6: Commit**: `feat(web): Agent panel and badge, link handling and App wiring`.

**As built (Task 8).** 50 new web tests (473 -> 523): AgentPanel 20, AgentBadge 11, App-level `App.agent.test.tsx` 19 (the plan's (a) to (h) plus the unrelated-hash, path-and-query, unusable-hash, paste-into-an-open-page, refused-token-then-retry, `get_state` and name-field cases). The App prop is `bridgeSocket?: (url) => SocketLike`. `AgentPanel` takes `initialLink: ParsedLink | null` (an unusable address-bar link is passed in as the error and shown, not dropped); the pasted text is parsed live, and the error appears as `role="alert"` while the status line is the one `aria-live="polite"` element. The panel keeps the link in React state only (never rendered; the input is cleared on Connect and the link is remembered so Connect works again after a disconnect). The badge has its own polite live text and a decorative dot; the "last change" line is the hook's `summary` ("The agent replaced the scene with a preset."); 5c-2 sets richer summaries. `App` strips only a hash that starts with `#bridge=`, so an unrelated fragment stays. Mutation checks, all run and caught: token written into the "ready" status text (3 tests failed) and into the "Connected" text (the token test failed); hash not stripped (5 failed); automatic connect from the address-bar link (2 failed). Web bundle (`vite build`): 1,375.13 kB (+20.93 kB over 1,354.20 kB, mostly zod through `@gcc/bridge`; gzip 411.47 kB); `dist` is git-ignored and was deleted.

---

### Task 9: End-to-end tests against the built server

**Files:** create `packages/mcp/src/live.spawn.test.ts`; modify `src/testing/helpers.ts` only if needed (a `connectWithArgs` already exists as `connect({ args, env })`).

All tests use the SDK client over stdio against `dist/mcp.js` (global setup builds it) and `FakeTab` as the browser.

- [ ] **Step 1: Tests (write first).**
  1. Start the server with `--bridge-port 0`, call `live_connect_link`: the structured `link` parses with `parseLink`, host part equals the configured/default web URL, the port is open on `127.0.0.1`; `tools/list` has the eleven tools; stderr contains `listening` but NOT the token (assert `not.toContain(token)`) and not the link.
  2. Lazy start: on a fresh server, `live_get_state` returns `isError` with the connect-link sentence and stderr has no `listening` line; the first `live_connect_link` makes stderr print `listening` and its text says the listener was started; a second call returns the same link and says it was already listening.
  3. Full session: FakeTab connects with the right origin and token; `live_get_state` returns the scripted preset and revision; `live_screenshot` returns an image block that decodes to a PNG with the right dimensions; `live_set_preset` with `shipped: "noise-field"` reaches the tab as `set_preset` params with `preset.name` equal to the shipped name and no `baseRevision`, with `baseRevision: 3` it is forwarded; a scripted `stale_revision` reply becomes the stale text.
  4. Wrong token, wrong origin, missing origin: refused; the tools still say no tab; (mutation checks below).
  5. Second tab refused with 4409 while the first keeps working; after the first disconnects, `live_get_state` says no tab and the second can connect.
  6. `renew: true` over MCP: old FakeTab closed with 4410, old token refused, new link works.
  7. `--no-live`: `live_connect_link` is an `isError` "switched off", no listener.
  8. `--web-url http://localhost:5199`: the link starts with it; the origin `http://localhost:5199` is accepted and the default `http://localhost:5173` is refused; `--allow-origin http://127.0.0.1:5199` makes that origin accepted too; `GCC_WEB_URL` env works and the argument wins.
  9. Shutdown: with a tab connected, close the SDK client (stdin EOF): the process exits with code 0 within 2 s and the FakeTab saw close code 1001 (use the raw session's `end()` to read the exit code); with the listener started but no tab, the same exit; after exit the port is no longer accepting connections.
  10. Stdout purity in a live session: use `rawSession` with `tools/call live_connect_link` plus a FakeTab session including a wrong-token attempt: every stdout line is JSON-RPC.
  11. Large replies: a FakeTab screenshot reply with a 2,000,001 byte PNG is refused by the server (schema/bytes), a reply with garbage bytes labelled PNG is refused with the "not a valid PNG" text; the server keeps serving.
  12. A request while the tab is slow (script a 300 ms delay) does not block an unrelated `list_shipped_presets` call (the event loop is free).
- [ ] **Step 2: Mutation checks** (rebuild between: the global setup rebuilds on each vitest run): remove the stop-on-stdin-end handler (test 9 fails by timeout/hang: use a 5 s guard in the test so the run fails fast, kill the child in `afterEach`); log the link in `Bridge` (test 1 fails); change `hostAllowed`/`originAllowed`/`tokensEqual` as in Task 3 and see the corresponding e2e fail; remove the PNG header check in `handleLiveScreenshot` (test 11 fails).
- [ ] **Step 3: Run** the whole mcp suite 3 times in a row (listener tests are the likeliest to flake: ports and timing); all pass; `pnpm test < /dev/null` for the whole repo.
- [ ] **Step 4: Commit**: `test(mcp): end-to-end live-link tests against the built server`.

**As built (Task 9).** 12 tests in `live.spawn.test.ts`, one per plan item, using the SDK client (`connect`) except shutdown and stdout purity (`rawSession`). mcp is now 240 passed + 3 skipped (three full runs in a row, all green). Differences: the shipped preset pushed is `noise-field`, whose `preset.name` is "Noise field (with sliders)" (the slug is not the name), so test 3 compares with `findShippedPreset("noise-field").preset.name`. Test 11's 2,000,001 byte reply is refused by the reply schema (`bytes` max), so the tool answers with the internal-error text, not the "not a valid PNG" text; the garbage-bytes case gets the PNG text. Test 8 also checks that with `--web-url` set the default origin gets 403 before the busy check. Mutation checks, run for real: origin check removed (tests 4, 8 fail); `tokensEqual` always true (4, 6, 10); the link logged (1, 10); stdin `end`/`close` hooks removed (9, by the 5 s guard); PNG header comparison removed (11). The Host check mutation is covered by Task 3's unit test only. All restored.

---

### Task 10: Real browser verification of 5c-1, docs checkpoint, merge point A

No new product code is expected. A defect found here is fixed test-first in the right package and committed as `fix(...)` with an "As built" note. Scratch directory `T=C:\Users\mgiesman\scratch-gcc-live` (`/c/Users/mgiesman/scratch-gcc-live` in Git Bash), outside the repo. Use the Playwright MCP tools (`browser_navigate`, `browser_snapshot`, `browser_click`, `browser_type`, `browser_take_screenshot`, `browser_evaluate`, `browser_console_messages`, `browser_network_requests`, `browser_close`; load their schemas with ToolSearch first).

- [ ] **Step 1: Build and start.** `pnpm --filter @gcc/mcp build < /dev/null`. Start the web dev server on a spare port in the background: `pnpm --filter @gcc/web exec vite --port 5199 --strictPort < /dev/null` (record when it prints ready; stop it at the end).
- [ ] **Step 2: A scripted driver for the MCP side** (no SDK import needed): write `T\driver.mjs` with the Write tool: it spawns `node C:\Users\mgiesman\Documents\Projects\generative-cell-canvas\packages\mcp\dist\mcp.js --web-url http://localhost:5199` with piped stdio, sends `initialize` (protocolVersion `2025-11-25`) and `notifications/initialized`, then loops forever watching `T\cmd` for files `N.json` (`{ "name": "...", "arguments": {...} }`), sends each as a `tools/call` with a fresh id, and writes the full reply (images as `T\out-N-image-K.png`, text blocks and `isError` into `T\out-N.json`) so that the implementer can interleave browser actions and tool calls. Run it in the background. The raw JSON-RPC approach needs no imports from the repo.
- [ ] **Step 3: Checklist (each item recorded as pass/fail with what was seen):**
  1. `live_get_state` before any link: `isError` with the connect-link sentence. `live_connect_link`: link starts with `http://localhost:5199/#bridge=`; record the port.
  2. Open the link with `browser_navigate`. The address bar no longer has the hash (`browser_evaluate` `location.href`), `browser_network_requests` shows NO websocket and no request containing the token, the panel says a link is ready, the badge is absent. Press Connect: the badge says "Agent connected" and `live_connect_link` now reports connected.
  3. `live_get_state`: the preset equals what Export JSON would write (compare with the Export JSON button's download text or `browser_evaluate` of the app's own data: at least grid, seed, layer count, first formula); the revision is a number. Type a character into the Seed field in the browser, `live_get_state` again: the revision is larger.
  4. `live_screenshot` at the default width and at 1600: save the PNGs, LOOK at them with the Read tool; they show the same picture as the canvas (`browser_take_screenshot` of the canvas for comparison); dimensions follow the grid aspect; record bytes and the time of each call. Change a formula in the browser to something broken (`nope(`): `live_screenshot` returns `isError` with the formula message, `live_get_state` shows `frame.ok: false` with layer and property; the canvas still shows the last good image; fix the formula.
  5. `live_set_preset` with `shipped: "honeycomb-flat"`: the canvas visibly changes to the honeycomb within a second; `browser_evaluate` of the canvas `toDataURL().length` and a hash before/after differ; the Seed field and grid kind show the preset's; the saved-presets list is unchanged (`localStorage` key `gcc.presets.v1` identical before/after via `browser_evaluate`); after about a second the draft key changed (autosave). With `baseRevision` set to an old number: stale error, canvas unchanged. With a 100 x 100 preset: reply arrives, "Updating..." behaviour recorded, screenshot is of the new scene.
  6. Undo: the badge shows "Undo agent changes"; click it: the previous scene is back; the button is gone. Push again, then type in a field: the Undo button disappears.
  7. Pause: click Pause; `live_set_preset` returns the paused error and the canvas is unchanged; `live_get_state` and `live_screenshot` still work; Resume; the push works.
  8. Disconnect: click Disconnect; the badge disappears; `live_get_state` says no tab. Connect again with the same link (paste it into the field): works. Wrong token: edit one character of the token in the pasted link: the panel says the token was refused; `live_connect_link` still says no tab.
  9. Wrong origin: navigate to `http://127.0.0.1:5199/` (a different origin), paste the link, Connect: the panel says it could not connect and names the page address; confirm in the driver's stderr log that the server logged a refusal and no token. Also run a Node script (in `T`, using the `ws` package from `packages/mcp/node_modules` by absolute path) that connects with `Origin: http://evil.example`, with no Origin, with the right origin but a wrong token, and with the right origin and token while the browser tab is connected (must be 4409): record each result.
  10. A second browser tab: open the link in `browser_tabs` new tab, Connect: "another tab is already connected". Close the first tab (no Disconnect): within about 30 s (two heartbeat ticks) `live_get_state` says no tab and the second tab can connect (record the real delay).
  11. `live_connect_link` with `renew: true`: the connected tab shows "The link was renewed" and the badge is gone; the old link is refused; the new link works.
  12. Close the driver's stdin (stop the driver): the server exits (no `mcp.js` process left: check with `tasklist` filtered on node and the command line, or by trying the port), and the tab's badge/status changes to "the agent server went away" within the heartbeat time.
  13. A background tab: switch tabs (`browser_tabs`) so the app tab is hidden, run `live_get_state`, `live_set_preset`, `live_screenshot` again: record whether they still answer and how long they take (throttling).
  14. `browser_console_messages`: no errors from the bridge code (record the known Canvas2D `willReadFrequently` warning separately).
  15. Measurements for the findings: round trip of `live_get_state` and a 100 x 100 `live_set_preset`; the largest WebSocket message seen (a 1600 px screenshot); `tools/list` size.
- [ ] **Step 4: Clean up.** Stop vite and the driver, `rm -rf /c/Users/mgiesman/scratch-gcc-live`, `git status --short` empty (apart from fix commits).
- [ ] **Step 5: Docs checkpoint (so that merge point A is releasable).** `packages/mcp/README.md`: new section "Live link (5c-1)" (what it is, the four tools with arguments, the flags and environment variables, the link and the Connect panel, pause, disconnect, undo, one tab, the security notes including that the token is in the link and visible to the agent, `renew`), fix the sentence "Nothing listens on a network port" (now: "Nothing listens until `live_connect_link` is called; then one loopback port"), the tool count in the headings ("The seven tools" stays and a new "The live tools" section is added), the tests line, known limits. Design doc: change the 5c line in the Phases list to `5c-1. (DONE <date> ...)` and `5c-2. (NEXT) ...`, and add "Phase 5c decisions" with the bullets of this plan's decisions section and a short "Phase 5c-1 findings" with the measurements and the checklist results. Commit: `docs: record Phase 5c-1 decisions and findings`.
- [ ] **Step 6: Run everything.** `pnpm install --frozen-lockfile < /dev/null`, `pnpm test < /dev/null` (core 325, node 64, cli 76 exactly; web, mcp and bridge higher; record the counts), `pnpm typecheck < /dev/null`, `pnpm --filter @gcc/web build < /dev/null` (record the JS size against 1,354.20 kB; delete `packages/web/dist`), `pnpm --filter @gcc/mcp build < /dev/null` (record the size against 1,967.58 kB), `git status --short` empty.

**As built / measured (Task 10).** Real run on 2026-12-06 with the Playwright MCP tools, Chromium. Deviations: (1) the pre-existing Vite dev server (pid 36436, `localhost:5173`, listens on `[::1]` only) was REUSED because Vite's command lock refuses a second dev server for the project without `--bypass-lock`; the driver was therefore started with `--web-url http://localhost:5173`. (2) The driver is a scripted SDK client (`@modelcontextprotocol/client` from the repo's `node_modules` by absolute path, in the scratch dir) that polls a `cmd` folder; its first version crashed on a half-written command file (fixed in the scratch copy), which closed the server, so items 10 and 12 were redone cleanly. (3) For the wrong-origin check a second Vite server was started with `--host 127.0.0.1 --port 5199 --bypass-lock` (stopped afterwards) so the page origin `http://127.0.0.1:5199` really exists. Results:
1. PASS: `live_get_state` before a link gives the connect-link sentence; `live_connect_link` link starts with `http://localhost:5173/#bridge=` (random port, e.g. 65173).
2. PASS: after load the address bar is `http://localhost:5173/`, no request contained the token, no WebSocket before the click, panel said "A link from an agent is ready (port N)", no badge; Connect gave the badge "Agent connected" and `live_connect_link` reported connected.
3. PASS: `live_get_state` preset (20 x 20 square, seed 1, 2 layers, first formula) equals the Scene panel; revision 0, after typing in Seed revision 1 and seed 12.
4. PASS: screenshots at 800 (97 ms, 295,621 bytes) and 1600 (109 ms, 661,359 bytes) viewed with Read and identical in content to the canvas; a broken `rotation` formula `nope(` gave `isError` with "layer 1, rotation: Unexpected end of expression (at char 5)", `frame.ok: false` with layerIndex 0, property rotation, start/end 5; the canvas PNG was byte-identical before and after the error.
5. PASS: `shipped: "honeycomb-flat"` changed the canvas (data URL length 278,954 -> 455,922), the grid select and layer tabs; saved presets key identical before and after (checked with a real saved preset "mine"), draft key changed, name field untouched; stale `baseRevision: 0` refused ("it is revision 4 now"); a 100 x 100 push replied in 58 ms, a 600 px screenshot of it took 200 ms (437,471 bytes) and showed the new scene.
6. PASS: Undo returned the ORIGINAL 20 x 20 scene after three pushes (coalescing), canvas data URL identical to the start, button gone; push again, typing in Seed removed the button.
7. PASS: Pause: push refused ("the user has paused agent control"), grid unchanged, `live_get_state` (reports paused) and `live_screenshot` worked, `live_connect_link` said paused; after Resume the push worked.
8. PASS: Disconnect removed the badge, `live_get_state` said no tab (server log "tab disconnected (1000)"); pasting a link with one changed token character gave "The token was refused", no token in the page text; pasting the right link reconnected.
9. PASS: page at `http://127.0.0.1:5199` got "Could not reach the agent server on port N ... this page's address (http://127.0.0.1:5199) must be the one the server was started with (--web-url)"; stderr "upgrade refused (origin)", token count in stderr 0. Raw `ws` client: evil Origin 403, no Origin 403, right Origin with wrong token closed 4401, right Origin and token while the tab was connected closed 4409.
10. PASS: second tab "Another tab is already connected to the agent. Disconnect it there first."; closing the connected tab without Disconnect was noticed in under 1 s (clean close 1001, log "tab disconnected (1001)"), the other tab then connected. The 30 s heartbeat path was NOT exercised (Chromium closes cleanly).
11. PASS: `renew: true`: tab showed "The agent made a new link and disconnected this tab...", badge gone, old link "token was refused", new link connected.
12. PASS: stopping the driver's stdin: server logged "tab disconnected (1001)" and "stopped" within 5 s, port closed, tab showed "The agent server closed the connection."
13. PARTIAL: with a second (blank) tab in front, `live_get_state` 8 ms, `live_set_preset` 72 ms, `live_screenshot` 89 ms; but Playwright's tab switch did not make the app page hidden, so real throttling was not observed.
14. PASS: no console errors from the bridge code. Only: favicon 404 (Vite), and one `net::ERR_CONNECTION_REFUSED` WebSocket error that the browser itself logged when an old link pointed at a dead server. No Canvas2D `willReadFrequently` warning appeared.
15. Measured: `live_get_state` 2 to 31 ms; 100 x 100 `live_set_preset` 38 to 58 ms; largest WebSocket message 2,510,452 base64 characters (a 1600 px screenshot of the 100 x 100 scene, 1,882,837 bytes, 241 ms; the limit is 2,000,000 bytes); `tools/list` 19,905 bytes. One 200 px screenshot right after Pause/Resume took 1,047 ms (single outlier, not reproduced).
User typing during an agent push: with the cursor in the `size` formula, an agent `set_preset` replaced the text, focus stayed, later keystrokes went in at the start of the new text, Undo was gone (the user edited after the push). No error.
**Defect found and fixed (commit `fix(web): handle an agent link pasted into the address bar of an already open page`).** Opening a link in an already open tab of the app (`http://localhost:5173/#bridge=...` typed into the address bar) is a hash-only navigation: the page does not reload, so the token stayed in the address bar and the panel offered nothing. `App` now listens for `hashchange`, strips a bridge hash and remounts the panel with the new link (two tests added in `App.agent.test.tsx`, one failed first); verified in the real browser. Left alone: the badge's "Last change" line stays after Undo; a formula-error reply reads "The current scene cannot be drawn: The scene cannot be drawn right now: ...". Final counts: core 325, node 64, web 525, cli 76, bridge 35, mcp 240 (+3 skipped). Web bundle 1,375.32 kB, mcp bundle 2,005.69 kB.

**MERGE POINT A.** At this point the branch contains a complete, tested, documented feature (connect, read, screenshot, push, pause, undo). The controller runs the final review of Part A (the review text below, without the 5c-2 items) and may merge to `master`. If merged, Part B continues on a new branch from `master`.

---

# Part B: 5c-2 (fine-grained live edits)

### Task 11: The edit operations in `@gcc/bridge`

**Files:** create `packages/bridge/src/edits.ts`, `edits.test.ts`; modify `protocol.ts` (`METHODS`, `MUTATING`, `PARAMS`, `RESULTS`), `protocol.test.ts`, `index.ts`.

- [ ] **Step 1: Tests first.** Every operation in the table of "Edit operations": a valid example parses; each required field missing fails; strict objects reject extra fields; `layer` must be an integer >= 0; `formula` at most 2000 characters (use `PRESET_LIMITS.formulaLength` from core); batch size 1 to 100; `op` unknown fails with a message that lists the valid ops; `setSlider` with none of `newName/value/min/max/step` fails ("nothing to change"); `setGrid` with none of `kind/cols/rows` fails; `setBackground` with none fails; `cols: 0`, `101`, `1.5` parse here (the schema checks type and integer-ness; the 1..100 range check is in the web with a better message, and `BRIDGE_LIMITS.maxGridSide` is checked by the schema too: decide one place, the schema, and assert `cols: 101` fails with "at most 100"); `seed` 3000000000 fails; non-finite numbers fail (zod rejects NaN and Infinity as JSON cannot carry them anyway).
- [ ] **Step 2: Implement** with `z.discriminatedUnion("op", [...])`, export `editSchema`, `Edit`, `applyEditsParamsSchema = z.strictObject({ edits: z.array(editSchema).min(1).max(100), baseRevision?: ... })`, `applyEditsResultSchema = z.strictObject({ revision, applied: z.number().int(), warnings, frame: frameInfoSchema })`. Add `"apply_edits"` to `METHODS` and `MUTATING`, `PARAMS`, `RESULTS`; the 5c-1 test that pinned `METHODS` is updated to four entries ("As built" note).
- [ ] **Step 3: Commit**: `feat(bridge): typed edit operations and the apply_edits method`.

---

### Task 12: Web: the pure edit application and the reducer action

**Files:** create `packages/web/src/state/agentEdits.ts`, `agentEdits.test.ts`; modify `editorState.ts`, `editorState.test.ts`.

- [ ] **Step 1: Tests first for `applyEdits(state, edits, step)`** (pure; returns `{ ok: true, state, warnings, applied } | { ok: false, errors: { index: number; message: string }[] }`; `step` is the existing reducer step passed in, so the module has only a type import from `editorState.ts` and there is no import cycle). One test per operation for the applied effect (compare with what the corresponding UI action sequence gives: for example `setFormula` equals `step(state, { type: "setFormula", index, property, text })`), and for every refusal with the exact message:
  - `setFormula`: layer out of range (message names the number of layers), unknown property (lists valid property names from `listProperties()`), formula over 2000 characters, `""` clears (the formula key is kept with empty text like the UI: blank formulas are dropped by `toPreset`).
  - `setShape`: unknown shape (lists `listShapes()` names).
  - `addLayer`: appends (and does NOT change `selected`), `at` inserts at that index, `shape`/`formulas` applied, unknown property in `formulas` refused, at 32 layers refused with "at most 32 layers" (the UI's reducer would ignore it silently).
  - `removeLayer`, `moveLayer` (`to` out of range refused; implemented as repeated `moveLayer` deltas; `selected` follows the user's layer the way the existing reducer does: assert that the SAME layer stays selected).
  - sliders: `addSlider` (duplicate name refused, 33rd refused, defaults), `setSlider` (rename; duplicate target name refused; merged range invalid refused with both numbers; value outside range refused; range-only change with the old value outside clamps and warns; unknown name refused listing the names), `removeSlider`.
  - `setGrid` (kind values, cols/rows 1..100 as text "7"; 101 refused), `setSeed` (range), `setBackground` (partial).
  - Atomic: a batch whose 3rd operation is invalid returns `ok: false` with `index: 2` and NO state; errors from several operations are all collected where independent (stop at the first invalid one: simpler, say so: one error per batch, with its index).
  - Sequential validity: `[addLayer, setFormula{layer: lastIndex}]` works; `[removeLayer{0}, setFormula{layer: 0}]` addresses the layer that was second.
  - Final net: a batch that leaves a state `toPreset` rejects (for example `addSlider` named `sin`, a reserved name, or a name core's `checkSliders` refuses) is `ok: false` with `toPreset`'s errors and the index of the last operation that touched sliders (or `-1` for "the result"); the state is unchanged.
  - `selected` is preserved except for removals.
  - Formula text that fails to compile is applied (no error from `applyEdits`; compile errors are the evaluator's business).
- [ ] **Step 2: Implement `agentEdits.ts`**, then in `editorState.ts` add the action `{ type: "applyAgentEdits"; requestId: string; edits: Edit[]; baseRevision?: number }` handled in `reduceOne` like `applyAgentPreset` (stale check, `applyEdits`, outcome `invalid_edit` with errors, undo coalescing, `agentUndo.afterRevision = state.revision + 1`; an all-no-op batch changes no content, creates no undo and reports `applied: n` with a warning "no change"). `nextId` stays monotonic (the composed actions use it).
- [ ] **Step 3: Reducer tests:** stale, atomic rejection leaves `state.layers` identical by reference, coalescing with `applyAgentPreset` (preset then edits then one undo restores the pre-preset scene), `revision` bumps once per batch, `agentOutcome.applied` equals the count, purity.
- [ ] **Step 4: Mutation checks:** remove the final `toPreset` net (the reserved slider name test fails); apply operations to the original state instead of the working state (the sequential test fails); skip the `selected` restore (the selection test fails); let `setGrid` clamp instead of refuse (the 101 test fails).
- [ ] **Step 5: Run** web tests and typecheck. Commit: `feat(web): pure agent edit application and the applyAgentEdits action`.

---

### Task 13: Web: the `apply_edits` handler and UI touches

**Files:** modify `packages/web/src/bridge/handlers.ts`, `handlers.test.ts`, `useAgentBridge.ts` (summary text), `App.agent.test.tsx`.

- [ ] **Step 1: Tests first** (handler): `apply_edits` while paused refused with nothing dispatched; rate limited like `set_preset`; stale revision gives `stale_revision` with `data.currentRevision`; invalid operation gives `invalid_edit` with the message and index in the text and nothing applied; a valid batch dispatches once and replies `{ revision, applied, warnings, frame }` where `frame` is the evaluation of the committed scene (a broken formula edit yields `frame.ok: false` with `layerIndex`, `property`, `start`, `end` and `applied: n`, reply `ok: true`); a batch of 100 operations works; a 101st is refused by the schema (`bad_request`).
- [ ] **Step 2: Implement** (a few lines next to `set_preset`: both mutating methods share the paused check, the rate limit and the outcome mapping, so factor them into one `mutate(method, action)` helper in `handlers.ts` as part of this task). `useAgentBridge` builds `lastActivity.summary` ("3 edits: layer 1 size, seed, background" capped at 80 characters).
- [ ] **Step 3: App-level tests (jsdom):** through the fake socket, an `apply_edits` batch changes the formula field text of layer 1 (the CodeMirror content, as the existing layer tests read it), the seed field and a slider's value; the user's selected layer tab does not change when the agent adds a layer; the reply on a broken formula carries the error and the layer tab shows its error dot; Undo agent changes reverts the whole run (two requests, one click); a user keystroke between two requests makes the second one with the old `baseRevision` fail and leaves the user's text; the saved-presets store is untouched.
- [ ] **Step 4: Mutation checks:** drop the stale check in the handler path (fails), apply without `paused` check (fails).
- [ ] **Step 5: Commit**: `feat(web): live edits through the bridge (apply_edits handler, summary, tests)`.

---

### Task 14: The `live_apply_edits` tool

**Files:** modify `packages/mcp/src/tools/live.ts`, `live.test.ts`, `server.ts`, `src/mcp.spawn.test.ts`, `src/live.spawn.test.ts`.

- [ ] **Step 1: Tests first.** Handler (with `FakeBridge`): arguments validated by the same `applyEditsParamsSchema` (a bad batch is an `isError` with the zod path text before any request is sent: assert the fake saw nothing); forwards `{ edits, baseRevision }` unchanged; success text: "Applied N edits. Revision R." plus warnings plus, if `frame.ok` is false, a LOUD paragraph "The scene now has a formula error: layer index 0 (layer 1 in the app), property size: <message> (characters a-b). The canvas still shows the last good picture; fix the formula with another edit." with `isError` NOT set (the edits are applied; retrying them would be wrong) and `structuredContent.frame` carrying the same data; `invalid_edit` is `isError` with "Nothing was applied. Operation 2 (setFormula): layer 5 does not exist; the scene has 3 layers (0 to 2)."; `stale_revision`, `paused`, `rate_limited` (with the retry delay), `busy`, `timeout`, `no_tab` have their sentences.
- [ ] **Step 2: Register `live_apply_edits`** (`inputSchema` from the edit schema: pass `applyEditsParamsSchema.shape` or the zod object itself; with `.describe()` on every field, including one line per operation kind; a worked example in the description: `{"edits":[{"op":"setFormula","layer":0,"property":"size","formula":"0.4 + 0.3 * sin(x)"},{"op":"setSeed","seed":7}],"baseRevision":12}`). Tool count 12; update the pinned list test, annotations (`destructiveHint: true`).
- [ ] **Step 3: e2e (`live.spawn.test.ts`)**: the FakeTab scripted `apply_edits` reply; a batch with 101 edits is refused by the schema at the MCP boundary (input validation error text), the tab saw nothing.
- [ ] **Step 4: Commit**: `feat(mcp): live_apply_edits tool`.

---

### Task 15: Real browser verification of 5c-2

Same setup as Task 10 (new scratch directory contents; driver reused by re-creating it). Checklist:

- [ ] **Step 1:** Connect as in Task 10 items 1 and 2. `live_get_state` for the starting revision.
- [ ] **Step 2: One batch, many parts, watched:** a single `live_apply_edits` with: `setGrid { kind: "hex-pointy", cols: 24, rows: 24 }`, `setSeed 7`, `setBackground { hue: 220, lightness: 0.1 }`, `addLayer { shape: "circle", formulas: { size: "0.3 + 0.2 * sin(x + y)", fillHue: "x * 15" } }`, `setFormula { layer: 0, property: "size", formula: "0.8" }`, `addSlider { name: "k", min: 0, max: 2, value: 1 }`, `setSlider { name: "k", value: 1.5 }`, `moveLayer { layer: 1, to: 0 }`. Record: the canvas changed (before/after canvas hashes; screenshots; LOOK at them), the fields in the panels show the new values (`browser_snapshot`), the layer count, the slider row; the reply's revision and `frame.ok`; the badge's last-change text; `live_screenshot` equals the canvas picture; `live_get_state` JSON, passed to `render_preset` through the same driver, renders the same picture (compare visually, record both sizes).
- [ ] **Step 3: Formula error through the agent:** `setFormula` with `nope(`: the reply carries the error with layer, property and character range, the layer tab shows the error dot, the canvas keeps the last good frame, `live_screenshot` returns the error; fix with another edit; error gone.
- [ ] **Step 4: Each refusal** (record the texts): layer 9, unknown property, unknown shape, `cols: 101`, `seed: 3000000000` (schema), duplicate slider name, 33 layers (do it with an `addLayer` loop in one batch), formula of 2001 characters, an empty `edits`, 101 edits, a slider range `min 2 max 1`. Each leaves the canvas and revision unchanged (check `live_get_state`).
- [ ] **Step 5: Conflict:** `live_get_state` (revision R); in the browser type a character in the Seed field; `live_apply_edits` with `baseRevision: R` returns stale with the current revision and nothing changed; the same batch with the new revision works; one without `baseRevision` also works (last writer wins). Type continuously in a formula field while the driver sends a batch without `baseRevision` to that same formula: record what the caret and text do.
- [ ] **Step 6: Undo and autosave:** a batch, then another batch, one click on Undo agent changes restores the scene from before the first; reload the page (no link) after a batch plus 1.5 s: the draft restored shows the agent's scene (autosave applies); the Presets list is unchanged.
- [ ] **Step 7: Big grid:** `setGrid` 100 x 100 hex then a formula edit: the reply time, the "Updating..." hint behaviour, the screenshot after the reply shows the new formula; a loop of 15 edits in one second: the 11th is `rate_limited` (record), the canvas still ends consistent with `get_state`.
- [ ] **Step 8: Pause and disconnect** mid-batch sequence behave as in Task 10 items 7 and 8 for `apply_edits`.
- [ ] **Step 9: Record and clean up** (stop servers, delete the scratch directory, `git status --short` empty).

---

### Task 16: Docs, final run, review and finish text

- [ ] **Step 1: Run everything:** `pnpm install --frozen-lockfile < /dev/null`, `pnpm test < /dev/null`, `pnpm typecheck < /dev/null`, both builds (record sizes), `git status --short` empty. Record the final counts: core exactly 325, node exactly 64, cli exactly 76; web, mcp, bridge new totals.
- [ ] **Step 2: `packages/mcp/README.md`:** complete the "Live link" section for 5c-2 (the fifth tool, the operation table with examples, `baseRevision` and the conflict rules, the undo rules, the interaction table, a worked agent session transcript from Task 15, the limits table: queue, timeouts, rate limit, message sizes), the configuration table with the four new options, the security notes, the troubleshooting list (link refused: wrong origin, wrong run, another tab; the tab in a background window; dev server on another port needs `--web-url`; reloading the page drops the connection and needs the link again), how to register with the new options (`-e GCC_WEB_URL=...`), the tests section (counts, the e2e design, the mutation checks that were run), known limits.
- [ ] **Step 3: Design doc** `docs/plans/2026-12-02-generative-cell-canvas-design.md`: Phases list: `5c-1` and `5c-2` DONE with dates and branch names; add the "Later" item changes if any; "Tech stack": add `ws` (live link) and `@gcc/bridge`; "Phase 5c decisions (live link)" (the decisions of this plan, final form, including As-built deviations) and "Phase 5c findings (carry into 6)": installed versions, final counts, bundle sizes (web and mcp), timings (round trips, screenshot sizes and times, heartbeat delay when a tab disappears), the checklist results of Task 10 and 15, the refusal texts table, deviations from this plan, known limits and follow-ups: no live source for `render_preset` and friends; the agent cannot save to the user's saved presets or read them; recompute twice on big grids (reply plus debounce); only the first formula error is reported (`computeFrame` stops at the first); background tab throttling; Vite HMR or a reload drops the connection; link needs `--web-url` for another address; the rendering of the MCP server blocks its event loop (worker-thread follow-up from 5b is still open and now also delays pongs); token visible to the agent and in transcripts; one level of undo; the revision counts no-op slider patches; reducer `agentOutcome` stays in state until the next agent request; CodeMirror caret behaviour for an agent edit of the focused field.
- [ ] **Step 4: Commit:** `docs: record Phase 5c decisions and findings, update the MCP README`.
- [ ] **Step 5: Final whole-branch review (done by the controller, not the implementer)** against this plan and the design doc; reviewers must not leave probe, scratch or temp files and `git status --short` must be clean. Check in particular: no file in `packages/core`, `packages/node`, `packages/cli` changed (`git diff master --stat`); `packages/web` changes are only the listed files; no `console.log`, `console.info`, `process.stdout` or `process.exit` added in `packages/mcp/src` (the hygiene tests) and no `ws` import outside `bridge/bridge.ts`; the listener binds `127.0.0.1` only, serves no HTTP content, checks Host, Origin and token (read `bridge.ts` and `auth.ts` once more with hostile inputs in mind: DNS rebinding, a page on another local port, a missing Origin, a token prefix, a huge frame, a flood of hellos, a second tab before and after authentication); the token never appears in logs, in the socket URL, in `localStorage`, in the DOM or in error messages (grep the code for every place the token variable is used); the tab connects only to `127.0.0.1` and never from an effect; every agent change goes through a reducer action and `toPreset` is the last gate; the reducer is still pure (no `Date.now`, no randomness, no I/O in `editorState.ts` and `agentEdits.ts`); `agentUndo` cannot destroy user edits; paused really blocks both mutating methods before any dispatch; screenshot bytes are verified before reaching the host; tool descriptions match the code (limits interpolated from `BRIDGE_LIMITS`, not typed twice); the pinned tool list has twelve tools; docs match the code; the web bundle growth is small (zod is shared with core). Fix findings with tests first, then finish the branch (merge, PR or keep) per the project workflow.

---

## Self-review (against the 2026-12-06 decisions and the brief)

- **(1) Fine-grained live edits plus read, screenshot, push:** design sections "Tools", "Edit operations", "What the agent sees", "Screenshot"; Tasks 5 (read, screenshot, push tools), 7 (handlers), 11 to 14 (operations: formula, shape, add/remove/move layer, slider add/set/remove with value and range, grid kind/cols/rows, seed, background; one batch tool with typed operations and why).
- **(2) Topology, MCP process hosts the WebSocket server, tab is the client, localhost only, per-run token:** "Library and package layout", "Connecting and the link"; Tasks 3 and 4; loopback asserted by a test.
- **(3) Explicit connecting only; Connect panel; link with params; Origin and token validation; one tab; clean close:** the link is a fragment (decision and reason given), Task 8 (panel, no auto-connect tests including StrictMode), Task 3 (Origin, Host, token, single tab behaviour for a second tab, close), Task 4 and 9 (clean shutdown and the process exiting).
- **Decide-and-justify items:** library (`ws`, reasons, rejected alternatives); protocol and where the types live (`@gcc/bridge`, why not core or mcp); how edits reach the reducer (new pure actions composing existing ones, outcome in state); validation parity and limits (strictness table, final `toPreset` net, 100 x 100 refusal vs import clamp); conflicts (revision counter, `baseRevision`, last-writer-wins when omitted); undo (one level, coalescing, CodeMirror history explained) and interactions (autosave, saved presets, Updating, export; table); indicator, pause and disconnect (badge); what the agent sees; screenshot path, defaults, caps and verification; tool names and count (five, `live_*`, existing seven untouched, pinned list tests updated to eleven then twelve); no-tab message; security list; lifecycle (lazy start, `--no-live`, port options); how the web app is served for the link (`--web-url`, dev server default); split into 5c-1 and 5c-2 with merge points.
- **Tests:** protocol unit tests (Task 2), reducer and action tests (Tasks 6, 12), component tests (Task 8), MCP tests with a fake browser (Tasks 3, 5, 14), the end-to-end test against the built server (Task 9), mutation checks for token, Origin, Host, revision, single tab, paused, payload, shutdown, stdout and token logging, and two real-browser tasks (10 and 15) that cover connect, edits, screenshot, canvas change, disconnect, wrong token and wrong origin.
- **Existing counts:** the baseline numbers are asserted in Tasks 10 and 16; core, node, cli unchanged exactly.
- **Placeholder scan:** every task states files, test cases and the commit message; where the plan gives code it is complete for what it shows; judgment left to the implementer is named with its rule (config URL normalisation form, tool description length, the exact wording of messages is given in the tests). Things not confirmed from docs or code are flagged: `ws` ESM wrapper and external bundling (Task 1), shutdown hook (Task 1 Step 7), jsdom `FileReader` for blobs (same approach as `files.ts`), `toBlob` in the fake canvas (copy the `ExportPanel` tests).
- **Type consistency:** `METHODS`/`PARAMS`/`RESULTS` (Task 2) drive the server's `request` validation (Task 3), the client's dispatch (Task 7) and the tools (Tasks 5, 14); `BridgeReply` and `ErrorBody` are the same type on both sides; `StateResult`/`FrameInfo` are produced by `handlers.ts` and printed by `tools/live.ts`; `AgentOutcome` (Task 6) is what `runAgent` resolves and what handlers map to error codes (`stale_revision`, `invalid_edit`, `invalid_preset` are in `ERROR_CODES`); `BRIDGE_LIMITS` is the single source for numbers (drift guards against `@gcc/mcp` limits, `@gcc/node` seeds and `@gcc/web` `MAX_DIM`); `Edit` (Task 11) is consumed by `applyEdits` (Task 12) and the tool (Task 14); `layer` is 0-based everywhere in the protocol and messages say "layer 1 in the app" for the 1-based wording.
- **Known risks to watch while implementing:** the listener keeping the process alive (Task 1 probe, Task 9 test); `ws` external in the bundle (Task 1 probe); a tab in a background window being throttled (Task 10 item 13); CodeMirror behaviour when an outside change hits the focused field (Task 15 Step 5); the double computation on big grids (measured); `agentOutcome` waiters and effects ordering in React (Task 7 hook tests, safety timeout); `jsdom` canvas `toBlob` support for the screenshot tests; flaky socket tests (Task 9 runs the suite three times).

## Open questions for the user (defaults chosen in this plan)

1. Should opening the link connect without pressing Connect? Default: no, one click is required (the most conservative reading of "explicit only").
2. `live_set_preset` replaces the whole scene like Import; the previous work is recoverable only through the one-level Undo until the user edits (and the draft is overwritten by autosave). Do you want a confirmation prompt in the tab for whole-preset pushes, or an automatic backup into the saved presets? Default: no prompt, no backup.
3. An agent edit that leaves a formula broken is applied and reported (not rejected), like typing. Is that the behaviour you want, or should the agent's formula edits be refused when they do not compile? Default: applied and reported.
4. A second tab is refused while one is connected (not replaced). OK?
5. The agent cannot rename the preset (the name field) and cannot save, load or delete the browser's saved presets. OK, or should `live_*` gain a "save to the saved list" action later?
6. Screenshots refuse when the scene has a formula error instead of returning the last good picture. OK?

## After this plan

Phase 6 items remain (animation with `t`, worker evaluation, WebGL, ...). The two 5b follow-ups that matter most for the live link are the worker thread for rendering in the MCP process (a long render delays pongs and replies) and moving evaluation off the main thread in the web app (a 100 x 100 edit still blocks the page for about 0.3 s, now also per agent edit).
