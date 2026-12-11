/** Every number of the live-link protocol in one place; the web app, the MCP server and the tests import it. */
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
  maxPendingHellos: 8,
  /** The largest frame a socket may send before its hello has been accepted (a hello is about 150 bytes). */
  maxHelloBytes: 1024,
  screenshot: { defaultWidth: 800, minWidth: 16, maxWidth: 1600, maxBytes: 2_000_000 },
  maxPresetChars: 1_000_000,
  maxEditsPerBatch: 100,
  /** Mutating requests the tab accepts per second. */
  tabMutationsPerSecond: 10,
  /** The sanity bound per grid side (equals MAX_SIDE in core and MAX_DIM in packages/web/src/evaluate.ts; tests pin both). The real limit is the cell-layer ceiling, PRESET_LIMITS.cellLayers. */
  maxGridSide: 10_000,
  /**
   * The most cells x layers the browser editor and the live link accept (measured: the 600 MB heap rule in
   * docs/plans/2026-12-10-grid-limits-design.md). The preset format (PRESET_LIMITS.cellLayers) and the CLI allow more.
   */
  maxCellLayers: 1_500_000,
  minSeed: -2_147_483_648,
  maxSeed: 2_147_483_647,
});
