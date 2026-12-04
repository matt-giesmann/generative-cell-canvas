import { describe, expect, it } from "vitest";

describe("localStorage isolation", () => {
  it("lets a test write to localStorage", () => {
    window.localStorage.setItem("leak", "1");
    expect(window.localStorage.getItem("leak")).toBe("1");
  });

  it("starts the next test with an empty localStorage", () => {
    expect(window.localStorage.getItem("leak")).toBeNull();
    expect(window.localStorage.length).toBe(0);
  });
});
