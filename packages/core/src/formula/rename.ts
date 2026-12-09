export interface IdentifierToken {
  name: string;
  start: number;
  end: number;
}

// Numbers are matched as a whole so that the "e5" of "1e5" is never read as an identifier.
const TOKEN = /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z_][A-Za-z0-9_]*/g;

/**
 * The identifiers of a formula text that can be variables: whole identifier tokens, not followed by `(` (a function
 * call) and not part of a number. Works on any text, parsable or not.
 */
export function findIdentifiers(text: string): IdentifierToken[] {
  const out: IdentifierToken[] = [];
  for (const m of text.matchAll(TOKEN)) {
    const first = m[0][0];
    if (!/[A-Za-z_]/.test(first)) continue; // a number
    const end = m.index + m[0].length;
    if (/^\s*\(/.test(text.slice(end))) continue; // a function call
    out.push({ name: m[0], start: m.index, end });
  }
  return out;
}

/**
 * Replace every use of the variable `from` in a formula text with `to`. Only whole identifier tokens are replaced:
 * function calls, identifier-like parts of numbers (`1e5`) and longer identifiers are left alone, as is all spacing.
 */
export function renameVariable(text: string, from: string, to: string): string {
  if (from === to) return text;
  let out = "";
  let last = 0;
  for (const t of findIdentifiers(text)) {
    if (t.name !== from) continue;
    out += text.slice(last, t.start) + to;
    last = t.end;
  }
  return out + text.slice(last);
}
