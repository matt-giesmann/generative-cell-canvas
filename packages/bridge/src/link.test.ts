import { describe, expect, it } from "vitest";
import { buildLink, parseLink } from "./link";

const TOKEN = "abcdefghijklmnopqrstuvwxyz012345";

describe("buildLink", () => {
  it("puts port and token in the fragment", () => {
    const link = buildLink("http://localhost:5173", 4567, TOKEN);
    expect(link).toBe(`http://localhost:5173/#bridge=4567&token=${TOKEN}`);
  });

  it("keeps path and query and replaces an existing hash", () => {
    const link = buildLink("http://localhost:5173/app/?x=1#old", 80, TOKEN);
    expect(link).toBe(`http://localhost:5173/app/?x=1#bridge=80&token=${TOKEN}`);
  });

  it("round trips", () => {
    expect(parseLink(buildLink("http://localhost:5173", 4567, TOKEN))).toEqual({ ok: true, port: 4567, token: TOKEN });
  });
});

describe("parseLink", () => {
  it("accepts a full URL, a fragment and the bare text, with whitespace", () => {
    const want = { ok: true, port: 1234, token: TOKEN };
    expect(parseLink(`http://localhost:5173/#bridge=1234&token=${TOKEN}`)).toEqual(want);
    expect(parseLink(`#bridge=1234&token=${TOKEN}`)).toEqual(want);
    expect(parseLink(`bridge=1234&token=${TOKEN}`)).toEqual(want);
    expect(parseLink(`  \n#bridge=1234&token=${TOKEN}\r\n `)).toEqual(want);
  });

  it("accepts the token params in either order", () => {
    expect(parseLink(`#token=${TOKEN}&bridge=65535`)).toEqual({ ok: true, port: 65535, token: TOKEN });
  });

  const bad: [string, string][] = [
    ["no hash", "http://localhost:5173/"],
    ["empty", ""],
    ["missing token", "#bridge=1234"],
    ["missing port", `#token=${TOKEN}`],
    ["port 0", `#bridge=0&token=${TOKEN}`],
    ["port 65536", `#bridge=65536&token=${TOKEN}`],
    ["fractional port", `#bridge=12.5&token=${TOKEN}`],
    ["non-numeric port", `#bridge=abc&token=${TOKEN}`],
    ["short token", "#bridge=1234&token=abc"],
    ["long token", `#bridge=1234&token=${"a".repeat(129)}`],
    ["slash in token", `#bridge=1234&token=${"a".repeat(20)}/${"b".repeat(5)}`],
    ["space in token", `#bridge=1234&token=${"a".repeat(20)}%20${"b".repeat(5)}`],
    ["two bridge params", `#bridge=1234&bridge=2345&token=${TOKEN}`],
    ["two token params", `#bridge=1234&token=${TOKEN}&token=${TOKEN}`],
  ];
  it.each(bad)("refuses %s", (_name, text) => {
    const r = parseLink(text);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.length).toBeGreaterThan(0);
  });

  it("never throws and never echoes the token in an error", () => {
    const secret = "S3CRET_token_value_1234567890/x";
    for (const text of [`#bridge=0&token=${secret}`, `#bridge=1&token=${secret}`, `#token=${secret}`, secret, `x#${secret}`]) {
      const r = parseLink(text);
      if (!r.ok) expect(r.error).not.toContain(secret);
    }
  });
});
