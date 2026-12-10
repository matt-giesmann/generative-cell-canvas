# Hide layer and spotlight: design

Date: 2026-12-09. Status: approved in conversation; plan in `2026-12-09-hide-spotlight.md`.

## Decisions (user, 2026-12-09)

- **Hide** is a layer property saved in the preset and skipped by every render (canvas, PNG, SVG, CLI, agent screenshots).
- **Spotlight** is view-only: only the on-screen canvas is affected; it is not saved, not in exports, not in the Log, not
  visible to the agent, and resets on reload. If any layer is spotlighted, only spotlighted layers are drawn on the canvas;
  a layer that is both hidden and spotlighted is drawn while spotlighted (spotlight overrides hide, so you can inspect it).

## Core

- Layer `hidden?: boolean` in the preset schema (strict object key; `true` only, `false` is omitted by `serializePreset`),
  `LayerSpec.hidden`. A hidden layer's formulas are still compiled and validated (errors are still reported), but no cells
  are evaluated or drawn for it (so it adds no non-finite warnings and costs nothing per cell). Canvas, SVG, svgRisk, node
  and CLI all skip it. The cell*layer limit keeps counting all layers (simple, conservative). Old presets load unchanged
  (additive, `PRESET_VERSION` stays 1, fingerprints untouched).
- The scene evaluation takes an optional view filter (a set of layer indexes to draw; when given it replaces the hidden rule
  for those layers: listed layers draw even if hidden, unlisted layers do not draw). Only the web canvas passes it.

## Web

- `LayerState.hidden?: boolean`; action `setLayerHidden { index, hidden }` (a content change: bumps revision, in Export
  JSON/Scene JSON, in the Log as `Layer 2 · hidden: no -> yes`).
- Spotlight: `EditorState.spotlight: number[]` of layer ids, NOT part of content (no revision bump, not in `toPreset`,
  Scene JSON, Log, `pickContent`, agent undo or `agentOutcome` logic); actions `toggleSpotlight { index }`,
  `clearSpotlight`; it follows layer moves (ids), drops removed layers, and clears on `loadPreset`/`loadScene`.
  The canvas frame input gets the view filter derived from it; exports, the Presets/Export panels, agent handlers
  (`get_state`, screenshot, edits) ignore it.
- UI: two icon buttons in the layer row after the move buttons: an eye (Hide layer / Show layer, `aria-pressed`) and a
  spotlight (Spotlight layer / Remove spotlight, `aria-pressed`); the dropdown option text gets a hidden marker `⊘` and
  a spotlight marker `★` (plus sr-visible words "hidden", "spotlighted" in the option text); a banner in the render bar
  while any spotlight is active ("Spotlight: layer 2, layer 3" with a Clear button) so it is never forgotten.
- Layer-limit and no-layer disabled rules as for the other buttons.

## Agent

- Op `setLayerHidden { layer, hidden }` (19 ops), atomic like the others, no-op detection, summary
  ("hid layer 2" / "showed layer 2"). `live_get_state` already shows `hidden` in the preset JSON. Spotlight is invisible to
  the agent and does not affect `live_screenshot`. The MCP tools/list budget has ~400 bytes of headroom: keep the op
  description minimal and trim elsewhere if needed.

## Out of scope

Lock layer, colour tags, hide-all/show-all shortcuts, per-cell hide (the `visible` formula property already exists).

## Testing

Core: schema, scene skip (no cells drawn, errors still reported), view filter semantics, svgRisk, serializePreset,
fingerprints unchanged. Web: reducer actions, spotlight follows move/remove/load, exports ignore spotlight, canvas frame
honours it, Log entry for hide, row buttons and markers, banner. Agent op tests. Real-browser check.
