// Standard output is the MCP protocol channel: one stray byte breaks the host's parser. A dependency that
// calls console.log would write there, so send those to standard error. This module must be the FIRST import
// of the entry (ES module imports run in order).
console.log = console.info = console.debug = (...args: unknown[]) => console.error(...args);
