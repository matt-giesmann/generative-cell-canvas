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
/** list_saved_presets reports at most this many files (sorted by name) and says when there are more. */
export const MCP_MAX_LISTED_FILES = 200;
/** list_saved_presets opens a file to read its name and grid only up to this size; bigger ones are listed without details. */
export const MCP_MAX_LIST_INSPECT_BYTES = 100_000;
/** The folder-safe file name stem is cut to this many characters (see safeName.ts). */
export const MAX_FILE_NAME_CHARS = 60;
