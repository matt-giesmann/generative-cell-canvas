export type ParsedLink = { ok: true; port: number; token: string } | { ok: false; error: string };

const TOKEN_RE = /^[A-Za-z0-9_-]{16,128}$/;

/** `<webUrl without hash>#bridge=<port>&token=<token>`. webUrl is trusted (it came from the server's own configuration). */
export function buildLink(webUrl: string, port: number, token: string): string {
  const url = new URL(webUrl);
  url.hash = `bridge=${port}&token=${token}`;
  return url.toString();
}

/** Accepts a full URL, a '#...' fragment or the bare 'bridge=...&token=...' text; trims whitespace. Never throws; errors never contain the token. */
export function parseLink(text: string): ParsedLink {
  const trimmed = text.trim();
  const hash = trimmed.indexOf("#");
  const fragment = hash >= 0 ? trimmed.slice(hash + 1) : trimmed;
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(fragment);
  } catch {
    return { ok: false, error: "That is not a link from the agent." };
  }
  const ports = params.getAll("bridge");
  const tokens = params.getAll("token");
  if (ports.length !== 1 || tokens.length !== 1) {
    return { ok: false, error: "The link needs exactly one bridge port and one token (#bridge=PORT&token=TOKEN)." };
  }
  const portText = ports[0]!;
  const port = /^\d{1,5}$/.test(portText) ? Number(portText) : NaN;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return { ok: false, error: "The port in the link must be a whole number from 1 to 65535." };
  }
  const token = tokens[0]!;
  if (!TOKEN_RE.test(token)) {
    return { ok: false, error: "The token in the link is not valid (16 to 128 letters, digits, '-' or '_')." };
  }
  return { ok: true, port, token };
}
