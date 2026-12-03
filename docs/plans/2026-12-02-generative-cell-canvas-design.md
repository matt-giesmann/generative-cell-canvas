# Generative Cell Canvas: Design

Date: 2026-12-02
Source: Google Doc brainstorm (v0.1), refined through Q&A.

## Goals

A personal creative tool. Cells on a square or hex grid are drawn from user-written math formulas. Still images are the primary output. Real-time animation is a later direction. The same core is usable from a web UI and from a chat/CLI interface.

## Decisions

| Topic | Decision |
|---|---|
| Audience | Personal tool. No accounts, backend or hosting. |
| Rendering | Canvas 2D first. WebGL/GLSL later. Formulas compile from an AST so a GLSL backend can be added. |
| Expressions | mathjs for parsing only. We walk its AST ourselves and generate plain JS (fast), later GLSL. |
| Grids | Square and hex both in v1 (pointy or flat top). |
| Cell contents | Layers of shapes with registry-defined properties. v1 uses one layer. |
| Export | PNG at any pixel size (4K, 5120x1440, custom). SVG is vector, capped by cell count (start 150x150, adjustable). |
| Architecture | Headless core. Web UI and CLI/MCP are thin wrappers. |
| Animation | Not in v1. `t` exists in the language and is fixed at 0. |

## Tech stack

- TypeScript everywhere, built with Vite, tested with Vitest.
- pnpm workspaces: `core`, `web`, `cli`.
- UI framework: React (chosen over Angular; the UI is a thin shell over the framework-free core, so this is easy to revisit). Tailwind CSS for styling.
- Formula editor: CodeMirror 6 (inline error markers, autocomplete).
- Formula parsing: mathjs (`math.parse` only) plus our own AST-to-JS code generator.
- Preset validation: zod schemas.
- Rendering: Canvas 2D, plus an SVG string writer. Node PNG via `@napi-rs/canvas`.
- Chat interface: CLI, and an MCP server using `@modelcontextprotocol/sdk`.
- Persistence: browser localStorage and JSON files.
- Lint: ESLint with an import-boundary rule (core may not import web or cli).

## Architecture

Modules in `core` (no DOM, React or localStorage):

1. **Formula engine:** parse, whitelist check, compile to `(vars) => number`. Errors carry character positions.
2. **Grid:** interface yielding cells with a center point and bounding size. Square and hex implementations. Pointy/flat orientation for hex.
3. **Registries:** shapes (circle, regular polygon, line, ring) and properties (fill hue, fill sat/light, stroke color, stroke thickness, size, rotation, opacity, visibility). Adding one is a single registry entry. The registries are queryable so UIs and chat can list what exists.
4. **Pipeline:** evaluates each layer's property formulas per cell and produces cell records.
5. **Renderers:** Canvas 2D (takes any Canvas 2D context) and SVG writer. Both read cell records.
6. **Presets:** versioned JSON schema (grid, seed, sliders, `layers` array), validation and migration.

Wrappers:

- **web:** split pane UI, CodeMirror editors, slider panel, preset manager, export dialog.
- **cli / MCP:** render preset to PNG or SVG, validate preset, list shapes/properties/functions/variables.

## Formula language

Variables: `x`, `y` (column, row), `u`, `v` (0-1 from cell center), `r`, `theta`, `t` (0 in v1), `q`, `s` (hex axial, hex grids only), user sliders, `pi`, `e`.

Functions (each must have a GLSL equivalent): `sin cos tan abs floor ceil sqrt pow min max mod mix clamp smoothstep noise`. Anything else is rejected.

Default property bindings: hue to fill hue, sat/light to fill, scale to size, rotation to rotation, mask to visibility (shown above 0.5). Empty properties use defaults, so one formula works alone. One seed per preset makes `noise` deterministic.

Errors are reported per property with position. The last good frame stays on screen.

## Data flow

formula text, mathjs parse, whitelist check, AST, JS function, per-cell evaluation over the grid, cell records, Canvas/SVG renderer.

## UI

Resizable split pane. Viewport with grid type, orientation, columns x rows, seed. Editor panel with layer tab, registry-built property fields, error markers, autocomplete. Slider panel (name, min, max, step, default). Preset manager (localStorage, JSON import/export) with shipped test presets: gradient, polar rose, noise field, hex honeycomb. Export dialog: PNG pixel size presets, SVG option disabled above the cell cap.

## Testing

- Vitest unit tests: formula engine, grids, registries, preset migration.
- Cell-record snapshots for the shipped test presets (data, not pixels).
- Export tests: SVG shape count and valid XML, PNG dimensions.
- Manual visual checklist per phase on both grids.

## Phases

1. Foundation: scaffold, formula engine, square grid, one layer and one property formula, Canvas 2D still image.
2. Full cell model: registries, default channels, stroke and thickness, hex grid, polar and axial variables.
3. Web UI: split pane, editor, sliders, viewport controls.
4. Presets and export: preset manager, JSON import/export, test presets, PNG at any size, SVG with cap.
5. CLI/MCP: render, validate and list commands over core.
6. Later: animation with `t`, WebGL/GLSL, multi-layer UI, audio, cursor variables, double-buffered state, video capture, live chat-to-browser link.

## Open items

- Raise the SVG cap after measuring file size and editor load time.
- Confirm the real PNG canvas size ceiling on the target machine.
- Neighbor lookup on the grid interface, needed only when the state channel is built.
- WebGL phase requires WebGL2 (uint arithmetic) for the noise hash to match the CPU version; expect ~1e-7 float32 differences, verify with the golden-value tests.

## Doc inconsistencies resolved

- SVG cap: 150x150 cells (was 150 vs 200 in the source doc).
