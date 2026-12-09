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
