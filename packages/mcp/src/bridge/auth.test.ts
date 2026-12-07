import { describe, expect, it } from "vitest";
import { hostAllowed, makeToken, normalizeOrigin, originAllowed, tokensEqual } from "./auth";

describe("makeToken", () => {
  it("is 32 characters of base64url and differs between calls", () => {
    const a = makeToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(makeToken()).not.toBe(a);
  });
});

describe("tokensEqual", () => {
  const token = makeToken();
  it("accepts only the identical token", () => {
    expect(tokensEqual(token, token)).toBe(true);
    expect(tokensEqual(token, makeToken())).toBe(false);
    expect(tokensEqual("", token)).toBe(false);
    expect(tokensEqual(token.slice(0, -1), token)).toBe(false);
    expect(tokensEqual(`${token}x`, token)).toBe(false);
    expect(tokensEqual(token.toUpperCase(), token)).toBe(false);
  });
});

describe("hostAllowed", () => {
  it("accepts the loopback names with the listener's own port only", () => {
    expect(hostAllowed("127.0.0.1:5000", 5000)).toBe(true);
    expect(hostAllowed("localhost:5000", 5000)).toBe(true);
    for (const bad of ["evil.com", "evil.com:5000", "127.0.0.1:5001", "127.0.0.1", "localhost", "[::1]:5000", "", undefined]) {
      expect(hostAllowed(bad, 5000), String(bad)).toBe(false);
    }
  });
});

describe("originAllowed", () => {
  const allowed = ["http://localhost:5173"];
  it("accepts the exact origin string", () => {
    expect(originAllowed("http://localhost:5173", allowed)).toBe(true);
  });
  it("refuses a missing header, null, a trailing slash, another host and another case", () => {
    for (const bad of [undefined, "null", "", "http://localhost:5173/", "http://127.0.0.1:5173", "HTTP://LOCALHOST:5173", "http://localhost:5174", "https://localhost:5173"]) {
      expect(originAllowed(bad, allowed), String(bad)).toBe(false);
    }
  });
  it("refuses everything when nothing is allowed", () => {
    expect(originAllowed("http://localhost:5173", [])).toBe(false);
  });
});

describe("normalizeOrigin", () => {
  it("keeps scheme, host and port only", () => {
    expect(normalizeOrigin("http://localhost:5173/some/path?x#y")).toBe("http://localhost:5173");
  });
});
