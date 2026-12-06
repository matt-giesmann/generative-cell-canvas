/** The only way this package writes diagnostics: to stderr. Standard output belongs to the MCP protocol. */
export function log(message: string): void {
  process.stderr.write(`${message}\n`);
}
