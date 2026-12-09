# Layer dropdown, icon buttons and named layers: design

Date: 2026-12-09. Status: approved in conversation; plan in `2026-12-09-layer-row.md`.

## Goal

Replace the row of layer tab buttons (plus four text buttons) with one compact line, and let layers have names that
are saved in the preset.

## UI

- One line: a dropdown (native `<select>`, grows to fill the row) and four icon buttons: Add layer, Remove layer,
  Move layer up (earlier), Move layer down (later). Icons are inline SVG (no new dependency). Each button has a
  `title` (hover help text) and an `aria-label` with the same words. Disabled rules and the layer-limit message
  (`A scene can have at most 32 layers.`) stay as they are today.
- The dropdown shows the current layer with the count, for example `2 / 5 · Eyes (circle)`; options read
  `1. Background (polygon)`, `2. Layer 2 (circle)` for unnamed layers (`Layer N`). A layer with a formula error gets
  `⚠` at the end of its option text and the select gets an `aria-describedby` note when the selected layer has one.
- A "Layer name" text field is the first control of the layer editor (above Shape). Empty means unnamed. The old
  tablist keyboard handling goes away (native select keyboard behaviour); the explanatory line "Layers are drawn in
  order; later layers are on top." stays.
- The layer editor panel is no longer a `tabpanel` of a `tablist`: it becomes a labelled `group`/`region`
  (`aria-labelledby` the select).

## Names in the preset

- Core: `layerSchema` gains an optional `name` (trimmed, 1 to `PRESET_LIMITS.layerNameLength` = 40 characters).
  Optional, so old presets still load, `PRESET_VERSION` stays 1, shipped presets and their fingerprint tests are
  unchanged (shipped layers are not named). The pipeline and rendering ignore the name.
- Web state: `LayerState.name?: string` (blank means none); `setLayerName` action; loading a preset or scene keeps names;
  `toPreset` omits a blank name. Names are content (they bump `revision`, appear in Export JSON and Scene JSON).
- Log tab: layer labels use the name when there is one (`Layer 2 "Eyes" · fillHue`); a rename is its own change
  (`Layer 2 name: (none) -> Eyes`).
- Agent: new edit op `setLayerName` (`layer`, `name`, `""` clears), and `addLayer` accepts an optional `name`.
  `EDIT_OPS` becomes 12; tool descriptions and READMEs are generated from or updated with the list; the live
  state already carries names through the preset JSON.
- CLI and MCP preset tools need no code change beyond docs and the validation message text if it lists layer keys.

## Out of scope

Colours or icons per layer, hiding or locking a layer from the row, drag-to-reorder.

## Testing

Core schema tests (name accepted, trimmed, blank and too long rejected, old preset unchanged); reducer, `toPreset`,
`diffContent` and `agentEdits` tests; bridge schema and MCP tool tests (pinned op lists); component tests for the
row (count text, option text, error mark, each icon's label and disabled state, add/remove/move/rename); the existing
tests that use the "Layers" tablist move to the select; a real-browser check; README and docs updates.
