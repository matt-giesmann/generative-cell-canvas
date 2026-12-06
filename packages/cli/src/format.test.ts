import { describe, expect, it } from "vitest";
import { describeProblems, formatSize, formatTable } from "./format";

describe("formatTable", () => {
  it("pads every column but the last, with two spaces between", () => {
    const text = formatTable(["NAME", "VALUE"], [["pi", "3.14"], ["tau-long", "6.28"]]);
    expect(text).toBe("NAME      VALUE\npi        3.14\ntau-long  6.28\n");
  });

  it("does not pad the last column and trims line ends", () => {
    expect(formatTable(["A", "B", "C"], [["x", "", "last"]])).toBe("A  B  C\nx     last\n");
  });
});

describe("formatSize", () => {
  it("uses decimal units", () => {
    expect(formatSize(0)).toBe("0 B");
    expect(formatSize(999)).toBe("999 B");
    expect(formatSize(1500)).toBe("1.5 KB");
    expect(formatSize(2_500_000)).toBe("2.5 MB");
  });
});

describe("describeProblems", () => {
  it("is one line for one problem and a counted list for several", () => {
    expect(describeProblems("a.json", ["grid.cols: must be at least 1"])).toEqual(["a.json: grid.cols: must be at least 1"]);
    expect(describeProblems("a.json", ["x: bad", "y: worse"])).toEqual(["a.json: 2 problems:", "  x: bad", "  y: worse"]);
  });
});
