import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/** 24 random bytes as base64url: 32 characters. */
export const makeToken = (): string => randomBytes(24).toString("base64url");

/** Constant time, and independent of the lengths: compare the SHA-256 digests. */
export function tokensEqual(given: string, expected: string): boolean {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/** Only the loopback names with the port the listener really has (DNS rebinding defence). */
export function hostAllowed(host: string | undefined, port: number): boolean {
  return host === `127.0.0.1:${port}` || host === `localhost:${port}`;
}

/** Exact match on the normalised origin; a missing header or "null" is refused. `allowed` holds `new URL(x).origin` strings. */
export function originAllowed(origin: string | undefined, allowed: readonly string[]): boolean {
  if (origin === undefined || origin === "null") return false;
  return allowed.includes(origin);
}

export const normalizeOrigin = (url: string): string => new URL(url).origin;
