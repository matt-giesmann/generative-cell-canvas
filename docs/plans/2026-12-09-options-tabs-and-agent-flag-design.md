# Options pane tabs and the agent build flag: design

Date: 2026-12-09. Status: approved in conversation; implementation plan to follow.

## Goals

1. Replace the one long scrolling options pane with three tabs: **Setup**, **Gen config**, **Export**.
2. Show the agent options (Agent link panel, agent badge, live bridge) only when enabled, so a publicly hosted build
   offers no link to a local MCP server and runs no bridge code.

## Tabs

The right pane gets a tab strip pinned at the top; only the panel below scrolls.

| Tab | Contents |
|---|---|
| Setup | Presets, Grid, Background, Scene JSON, Agent link (only when the agent is enabled) |
| Gen config | Layer tabs and layer editor, Sliders |
| Export | Export image, Export/Import JSON |

- The canvas, status bar and agent badge stay in the left pane, so errors and warnings show on every tab.
- The selected tab is plain UI state in `App` (default: Gen config). It is not persisted.
- Inactive panels stay mounted but hidden (`hidden` attribute), so editor state, the Scene JSON draft and CodeMirror
  histories survive tab switches. Hidden panels drop out of role queries, so tests open a tab before using its panels.
- Accessibility: WAI-ARIA tabs (`tablist`, `tab`, `tabpanel`, `aria-selected`, `aria-controls`), roving tabindex,
  arrow keys, Home and End. The layer tabs stay a second, nested tablist inside Gen config.
- Existing tests count `role="tab"` as layers; they must be updated to scope to the layer tablist. Tests that touch a
  panel on another tab switch tabs first.

## Agent flag

- One module constant `AGENT_ENABLED`, from `import.meta.env.VITE_ENABLE_AGENT`.
- Default: on in dev (`import.meta.env.DEV`), off in production builds. `VITE_ENABLE_AGENT=1` turns it on in a build and
  `=0` turns it off in dev.
- When off: `AgentPanel` and `AgentBadge` are not rendered; the hook stays called (hooks cannot be conditional) but is never given a link, so no WebSocket client exists;
  an `#bridge=...` hash link is ignored and not consumed. `connect` is only reachable from the panel, so no socket is
  ever created. (Tree-shaking the bridge code out of the bundle is not required.)
- Docs: README and the MCP README say a production build needs `VITE_ENABLE_AGENT=1` for the live link.

## Testing

Component tests for tab switching, keyboard handling and per-tab contents; agent tests run with the flag on; a new test
with the flag off (panel absent, no connection from a hash link); full suite and typecheck; a real-browser pass with
Playwright (tabs, canvas still updates, live link in dev, production build has no agent UI); README and TODO updated.

## As built

- **Tabs.** `OptionsTabs` keeps every panel mounted and hides the inactive ones with `hidden`, so the Scene JSON draft,
  CodeMirror histories and panel messages survive tab switches. The tab strip is `sticky top-0` inside the right
  pane's scroll container. Default tab: Gen config. A link that arrives (at load or by hashchange) selects Setup.
- **Where things went (differs from the first sketch).** A render bar sits ABOVE the image in the left pane: the
  Preview radio group (Fit / Sharp / Fixed) and the agent badge (only when connected and the flag is on). The options
  pane holds only the tabs. The Agent link panel is the first panel in Setup, rendered only when the flag is on.
  Export JSON / import (`ExportImport`) moved from the presets panel to the Export tab.
- **Preview modes.** Fit: the 600 px frame, canvas stretched to the pane with CSS. Fixed: 600 px wide. Sharp: the frame
  is recomputed at the left pane's width times `devicePixelRatio`, measured with a `ResizeObserver`, debounced about
  150 ms, rounded to 50 px, clamped to 200..2000 px (the `MAX_CANVAS_HEIGHT` cap and its warning still apply). The mode
  is stored in the browser and falls back to Fit when the stored value is bad.
- **Agent flag.** As designed: `VITE_ENABLE_AGENT`, on in dev, off in production unless `=1`.
- **Known follow-up.** Undo of a deleted saved preset no longer clears after a JSON import, because Export JSON left
  `PresetsPanel` (listed in `docs/TODO.md`).
- **Tests.** Web suite: 677 tests (616 before this work); core 325, bridge 86, node 64, cli 76, mcp 268 (3 skipped). Root `pnpm test` and `pnpm typecheck` green.
- **Real-browser check (Chromium via Playwright, Vite dev server and production builds).**
  - Tabs switch by mouse and by arrow keys (wraps, Home/End); each tab shows the right panels; Agent link is first in
    Setup.
  - Moving a slider used in a formula changes the canvas; a formula error shows in the status bar on all three tabs.
  - At 1000 x 500 the tab strip stays at the same y while the pane scrolls (the scroller is the pane's
    `overflow-auto` div); the page itself does not scroll.
  - Preview: Fixed stays 600 px wide; Fit stretches the canvas to the pane (no recompute while the splitter moves);
    Sharp settles on the pane width rounded to 50 px about 150 ms after the splitter stops (248 px pane gave a 250 px
    canvas, 1033 px gave 1050 px) and stays there across two reads a second apart, so there is no resize feedback loop.
    The mode survives a reload.
  - Production build without the flag: no Agent panel or badge, `/#bridge=1234&token=abc` stays in the address bar, and
    the network log shows only the page, script and stylesheet (no websocket request). With `VITE_ENABLE_AGENT=1` the
    Agent link panel is present.
  - Not verified: a devicePixelRatio other than 1 (Sharp's multiplier is unit-tested only), the render bar wrapping with
    the agent badge visible (the bar fits on one line at the narrowest pane without a badge), and a real agent
    connection.
