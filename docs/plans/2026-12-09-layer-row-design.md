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

## As built

Deviations from the design above:

- The count is a separate visible `<span>` (`2 / 5`) before the select, not part of the option text (a native select
  shows only the selected option's text). Options read `1. Name (shape)`.
- The keyboard-model test of the old tabs was replaced by native select behaviour (arrow keys change the layer).
- A rename is content for the Log and the preset, but it is excluded from the frame key, so it does not recompute or
  redraw the canvas.
- The MCP tool-list size budget was raised to 26,000 bytes (the `setLayerName` op and the `name` field).
- `EDIT_OPS` is 12. `setLayerName` and `addLayer` with a name are applied atomically with the other ops.
- Found in the browser: at a 480 px window the split pane leaves the options pane only about 147 px (the splitter
  minimums are 280 + 320), so the four buttons plus a select could not fit and overflowed the pane. Fix: the row wraps
  (`flex-wrap`, select `min-w-[5rem]`); it stays on one line down to a 600 px window (pane about 282 px) and wraps
  below that.

Browser check (Chromium, own dev server):

- One line at 1400 px (pane 722 px), 1000 px (pane 307 px) and 600 px; wrapped, nothing clipped, at 480 px.
- Buttons have the right `title` and `aria-label`; Tab reaches them in order and Enter adds a layer; the select
  changes layer with the arrow keys. The native hover tooltip is drawn by the OS and is not observable in headless
  screenshots (only the `title` attributes were checked).
- Add, remove, move up and down update the option text and the `n / m` count; the disabled states are right at the
  ends and at the 32-layer limit (the limit message is linked by `aria-describedby`).
- Rename: the option text updates, no recompute (no `aria-busy`, canvas image unchanged), the Log shows
  `Layer 2 name: (none) -> Eyes` (typing is merged into one entry), Scene JSON and Export JSON contain
  `"name": "Eyes"`, importing that JSON keeps it, and a shipped preset shows `Layer N (shape)`.
- A formula error gives the option a warning mark; the editor group's accessible name is the select's selected option
  text (`1. Layer 1 (polygon) <warning>`), and the select is described by "This layer has a formula error.".
- The icons look right at their real size. Not verified: a real agent connection, a devicePixelRatio other than 1.

Tests at the end: core 330, bridge 93, node 64, cli 76, mcp 268 (+3 skipped), web 771.
