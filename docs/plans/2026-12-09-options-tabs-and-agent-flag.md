# Options tabs and agent build flag Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Split the options pane into Setup / Gen config / Export tabs and show the agent options only when a build flag enables them.

**Architecture:** A small `OptionsTabs` component renders a WAI-ARIA tablist and keeps every panel mounted, hiding inactive ones with the `hidden` attribute (state survives; hidden panels leave role queries). `App` owns the selected tab and an `agentEnabled` prop (default from `VITE_ENABLE_AGENT`, on in dev, off in production) that gates the Agent panel, badge and hash-link handling. Design: `docs/plans/2026-12-09-options-tabs-and-agent-flag-design.md`.

**Tech Stack:** React 19, TypeScript, Tailwind, Vitest + Testing Library (jsdom), Vite. Work in `packages/web`. Node 22.12+ (`nvm use 22.22.3`), pnpm. Run tests with `pnpm exec vitest run <file> < /dev/null` from `packages/web`; never chain commit after a test command through a pipe (a failing test must stop the chain: use `&&` without `| grep` on the test command).

Baseline before starting: `pnpm test` all green (web 616 tests), `git status --short` clean.

---

### Task 1: The agent flag

**Files:**
- Create: `packages/web/src/agentFlag.ts`, `packages/web/src/agentFlag.test.ts`
- Modify: `packages/web/src/vite-env.d.ts`, `packages/web/src/App.tsx`
- Test: `packages/web/src/App.agent.test.tsx` (add a describe block)

**Step 1: failing test** `agentFlag.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { resolveAgentEnabled } from "./agentFlag";

describe("resolveAgentEnabled", () => {
  it("is on in dev and off in production by default", () => {
    expect(resolveAgentEnabled(undefined, true)).toBe(true);
    expect(resolveAgentEnabled(undefined, false)).toBe(false);
  });
  it("lets VITE_ENABLE_AGENT override both ways", () => {
    expect(resolveAgentEnabled("1", false)).toBe(true);
    expect(resolveAgentEnabled("true", false)).toBe(true);
    expect(resolveAgentEnabled("0", true)).toBe(false);
    expect(resolveAgentEnabled("false", true)).toBe(false);
  });
  it("treats an unrecognised value like unset", () => {
    expect(resolveAgentEnabled("maybe", true)).toBe(true);
    expect(resolveAgentEnabled("", false)).toBe(false);
  });
});
```

**Step 2:** run `pnpm exec vitest run src/agentFlag.test.ts < /dev/null`; expect FAIL (module missing).

**Step 3:** `agentFlag.ts`:

```ts
/** Whether the agent options (Agent link panel, badge, live bridge) are available in this build. */
export function resolveAgentEnabled(flag: string | undefined, dev: boolean): boolean {
  const v = flag?.trim().toLowerCase();
  if (v === "1" || v === "true") return true;
  if (v === "0" || v === "false") return false;
  return dev;
}

export const AGENT_ENABLED = resolveAgentEnabled(import.meta.env.VITE_ENABLE_AGENT, import.meta.env.DEV);
```

Add to `vite-env.d.ts`: `interface ImportMetaEnv { readonly VITE_ENABLE_AGENT?: string }` and `interface ImportMeta { readonly env: ImportMetaEnv }`.

**Step 4: failing App tests.** In `App.agent.test.tsx` add (look at how existing tests there build a link and inject `bridgeSocket`/`FakeSocket`, and copy that setup):
- `render(<App agentEnabled={false} />)`: no element with label "Agent link"/heading "Agent link", no "Agent connection" region.
- with `agentEnabled={false}` and `window.location.hash = "#bridge=1234&token=abc"` before render (use a valid link built the way existing tests do): the hash is still in `window.location.hash` after render, and `FakeSocket` created no sockets.
- `agentEnabled` default in tests is on (vitest runs with `DEV` true), so existing tests stay unchanged.

**Step 5: implement in `App.tsx`:** add prop `agentEnabled?: boolean` (default `AGENT_ENABLED`). Render `<AgentBadge>` only when enabled; render `<AgentPanel>` only when enabled; in the hash `useEffect` return early when not enabled (and make the `useState` initialiser `arrived` use `agentEnabled ? readHashLink() : null`). Keep `useAgentBridge` called unconditionally (hooks), it never connects without a link.

**Step 6:** run the new tests, whole `App.agent.test.tsx`, and `pnpm typecheck`; all pass. **Commit:** `feat(web): VITE_ENABLE_AGENT flag hides the agent options` (with the Co-Authored-By trailer from the session's attribution rule).

---

### Task 2: The OptionsTabs component

**Files:**
- Create: `packages/web/src/components/OptionsTabs.tsx`, `packages/web/src/components/OptionsTabs.test.tsx`

**Interface:**

```tsx
export interface OptionsTab { id: string; label: string; content: ReactNode }
export function OptionsTabs({ tabs, selected, onSelect }: { tabs: OptionsTab[]; selected: string; onSelect: (id: string) => void })
```

**Behaviour:** a `div role="tablist" aria-label="Options"` of `button role="tab"` (`id=options-tab-<id>`, `aria-selected`, `aria-controls=options-panel-<id>`, `tabIndex` 0 for selected else -1); one `div role="tabpanel"` per tab (`id=options-panel-<id>`, `aria-labelledby`, `hidden` when not selected) containing `content`, ALL rendered. ArrowLeft/ArrowRight wrap, Home/End, moving focus and calling `onSelect`. Tab strip is `sticky top-0` with a background so it stays pinned while the pane scrolls; style like `LayerTabs` (selected tab visibly different; copy its classes).

**Step 1: failing tests** (`OptionsTabs.test.tsx`), a small wrapper holding `selected` state:
- renders three tabs, selected has `aria-selected=true`, others false and tabindex -1.
- clicking a tab calls onSelect and shows its panel; inactive panels are `hidden` but still in the DOM (`container.querySelector`), so a child's state survives a switch (render an `<input>` in tab A, type, switch to B and back, value kept).
- ArrowRight from last wraps to first, Home/End work, focus moves.
- `getByRole("tabpanel")` returns only the selected panel (hidden ones are excluded).

**Step 2:** run, expect FAIL. **Step 3:** implement. **Step 4:** run, expect PASS; `pnpm typecheck`. **Commit:** `feat(web): OptionsTabs component`.

---

### Task 3: Use the tabs in App and update the existing tests

**Files:**
- Modify: `packages/web/src/App.tsx`
- Create: `packages/web/src/test/openTab.ts`
- Modify (as the failures show): `App.test.tsx`, `App.agent.test.tsx`, `App.draft.test.tsx`, `App.delay.test.tsx`, `components/{ExportImport,ExportPanel,ExportPanel.pending,ExportPanel.svgRisk,layers,panels,PresetsPanel,shell}.test.tsx`

**Step 1:** `test/openTab.ts`:

```ts
import { fireEvent, screen } from "@testing-library/react";
/** Switch the options pane to a tab by its label ("Setup", "Gen config" or "Export"). */
export const openTab = (name: string) => fireEvent.click(screen.getByRole("tab", { name }));
```

**Step 2: implement in `App.tsx`:** `const [tab, setTab] = useState("gen")`; right pane becomes
```tsx
<aside className="flex flex-col"> <OptionsTabs selected={tab} onSelect={setTab} tabs={[
  { id: "setup", label: "Setup", content: <div className="flex flex-col gap-4">{agentEnabled && <AgentPanel .../>}<PresetsPanel .../><GridPanel/><BackgroundPanel/><ScenePanel .../></div> },
  { id: "gen", label: "Gen config", content: <div ...><LayerTabs/><LayerEditor/><SlidersPanel/></div> },
  { id: "export", label: "Export", content: <ExportPanel .../> }]} /> </aside>
```
`ExportPanel` already holds export image and the JSON export/import (confirm: if `ExportImport` is rendered inside `ExportPanel` leave it; if it lives elsewhere, put it in the Export tab). When an agent link arrives (the `arrived` state changes, or a bridge connects), call `setTab("setup")` so the user sees the panel: do it in the `hashchange` handler and when the initial link exists.

**Step 3:** run the whole web suite: `pnpm exec vitest run < /dev/null`. Fix failures one file at a time with `openTab("Setup")` / `openTab("Export")` before the interactions (Gen config is the default so layer and slider tests need nothing). Layer-tab tests that count `getAllByRole("tab")` must scope: `within(screen.getByRole("tablist", { name: "Layers" })).getAllByRole("tab")`. Do not weaken assertions; if a test relied on seeing a panel at once, add the tab switch.

**Step 4:** add tests in `App.test.tsx`: default tab is Gen config (layers visible, Grid not); each tab shows the right panels (Setup: Presets, Grid, Background, Scene JSON; Gen config: Layers, Sliders; Export: Export image); the status bar error still shows after switching to Export; Scene JSON draft text typed in Setup survives Export and back; with `agentEnabled` the Agent link is in Setup; a hashchange link switches to Setup.

**Step 5:** full `pnpm test` and `pnpm typecheck` green. **Commit:** `feat(web): options pane in Setup, Gen config and Export tabs`.

---

### Task 4: Real-browser check, docs, finish

**Files:** `README.md`, `packages/mcp/README.md`, `docs/TODO.md`, the design doc (findings), `docs/plans/2026-12-02-generative-cell-canvas-design.md` (one line under phases).

**Step 1:** start `pnpm dev` (background), use Playwright MCP tools: tabs switch with mouse and arrow keys, panels per tab, canvas still updates when a slider moves, a formula error shows in the status bar on every tab, narrow window still usable, tab strip stays pinned while scrolling. Screenshot each tab. Then `VITE_ENABLE_AGENT=0 pnpm dev` or a production `pnpm --filter @gcc/web build` + preview: no Agent link panel in Setup, no Agent badge, `#bridge=...` URL left untouched and no WebSocket request (check network). Then a build with `VITE_ENABLE_AGENT=1` shows it. Stop servers.

**Step 2:** docs: README "Use the web app" describes the three tabs and the flag; MCP README says a production build needs `VITE_ENABLE_AGENT=1`; TODO: tick off the two items (tabs, conditional agent options); design doc: add a short "As built" note (deviations, test counts).

**Step 3:** full `pnpm test`, `pnpm typecheck`, `git status --short` clean. Commit docs, push (CI must stay green: the new tests must not be slow; use `fireEvent` for bulk clicks). **Finish:** merge to master (work on a branch `options-tabs`, fast-forward merge after the run is green).
