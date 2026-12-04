import { describe, expect, it } from "vitest";
import { formatBytes } from "./format";

describe("formatBytes", () => {
  it("uses B, KB, MB and GB with decimal multiples", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(999)).toBe("999 B");
    expect(formatBytes(1_000)).toBe("1 KB");
    expect(formatBytes(820_400)).toBe("820 KB");
    expect(formatBytes(1_400_000)).toBe("1.4 MB");
    expect(formatBytes(58_982_400)).toBe("59.0 MB");
    expect(formatBytes(200_000_000)).toBe("200.0 MB");
    expect(formatBytes(2_500_000_000)).toBe("2.5 GB");
  });
});
