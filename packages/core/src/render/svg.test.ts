import { describe, expect, it } from "vitest";
import { exportSize } from "../export/size";
import { createHexGrid } from "../grid/hex";
import { createSquareGrid } from "../grid/square";
import type { Grid } from "../grid/types";
import { evaluateScene, type SceneSpec } from "../scene";
import { FakeCtx } from "../testing/fakeCtx";
import { hslPartsToHex } from "./color";
import { renderScene } from "./scene";
import { renderSceneToSvg, type SvgOptions, xmlEscape } from "./svg";

const scene = (grid: Grid, spec: SceneSpec) => evaluateScene(grid, spec, { seed: 1 });
const svg = (grid: Grid, spec: SceneSpec, opts: SvgOptions = {}) => renderSceneToSvg(grid, scene(grid, spec), opts);
const one = createSquareGrid(1, 1);
const head = (w: number, h: number) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">\n`;

describe("renderSceneToSvg: golden output", () => {
  it("writes only the background for a scene with no layers", () => {
    expect(svg(createSquareGrid(2, 1), { layers: [] }, { width: 100 })).toBe(
      head(100, 50) + '<rect width="100" height="50" fill="#121212"/>\n</svg>\n'
    );
  });

  it("omits the background rect when transparent", () => {
    expect(svg(createSquareGrid(2, 1), { layers: [] }, { width: 100, transparent: true })).toBe(head(100, 50) + "</svg>\n");
  });

  it("writes a default polygon as a hexagon at the cell centre, inside its layer group", () => {
    expect(svg(one, { layers: [{ shape: "polygon" }] }, { width: 100 })).toBe(
      head(100, 100) +
        '<rect width="100" height="100" fill="#121212"/>\n' +
        '<g data-layer="1" data-shape="polygon" stroke-linejoin="miter" stroke-miterlimit="10">\n' +
        '<polygon points="100,50 75,93.301 25,93.301 0,50 25,6.699 75,6.699" fill="#269dd9"/>\n' +
        "</g>\n</svg>\n"
    );
  });

  it("writes a centred circle with opacity and a stroke as one element", () => {
    const spec: SceneSpec = {
      background: { hue: 220, saturation: 0.3, lightness: 0.08 },
      layers: [{ shape: "circle", formulas: { size: "0.5", fillAlpha: "0.5", strokeWidth: "0.1", strokeAlign: "0.5", strokeHue: "120" } }],
    };
    const out = svg(one, spec, { width: 100 });
    expect(out).toContain(
      '<g data-layer="1" data-shape="circle" stroke-linejoin="miter" stroke-miterlimit="10">\n' +
        '<circle cx="50" cy="50" r="25" fill="#269dd9" fill-opacity="0.5" stroke="#52e052" stroke-width="10"/>\n' +
        "</g>\n"
    );
  });

  it("includes an escaped title after the svg tag", () => {
    const out = svg(one, { layers: [] }, { width: 100, title: 'Tom & "Jerry" <1>' });
    expect(out).toContain('viewBox="0 0 100 100">\n<title>Tom &amp; &quot;Jerry&quot; &lt;1&gt;</title>\n<rect');
    expect(svg(one, { layers: [] }, { width: 100, title: "   " })).not.toContain("<title>");
  });
});

describe("renderSceneToSvg: behaviour", () => {
  it("is deterministic", () => {
    const grid = createHexGrid(4, 4, "pointy");
    const spec: SceneSpec = { layers: [{ shape: "polygon", formulas: { size: "0.5 + 0.4 * noise(u * 4, v * 4)", rotation: "u" } }] };
    expect(svg(grid, spec)).toBe(svg(grid, spec));
  });

  it("uses the grid aspect for the size, with a default width of 1000", () => {
    const grid = createHexGrid(16, 14, "flat");
    const size = exportSize(grid, 1000);
    expect(svg(grid, { layers: [] })).toContain(`width="${size.width}" height="${size.height}" viewBox="0 0 ${size.width} ${size.height}"`);
  });

  it("keeps the layer group (empty) when nothing in a layer is drawn, and draws no shapes", () => {
    const out = svg(one, { layers: [{ shape: "polygon", formulas: { visible: "0" } }] }, { width: 100 });
    expect(out).toContain('<g data-layer="1" data-shape="polygon"');
    expect(out).not.toContain("<polygon");
  });

  it("writes layers in order", () => {
    const out = svg(one, { layers: [{ shape: "circle" }, { shape: "polygon" }] }, { width: 100 });
    expect(out.indexOf('data-layer="1" data-shape="circle"')).toBeLessThan(out.indexOf('data-layer="2" data-shape="polygon"'));
  });

  it("uses one element for a centred stroke and two for an inward or outward one", () => {
    const count = (align: string) =>
      svg(one, { layers: [{ shape: "polygon", formulas: { strokeWidth: "0.1", strokeAlign: align } }] }, { width: 100 }).match(/<polygon/g)!.length;
    expect(count("0.5")).toBe(1);
    expect(count("0")).toBe(2);
    expect(count("1")).toBe(2);
  });

  it("writes a stroke-only ring with fill none", () => {
    const out = svg(one, { layers: [{ shape: "circle", formulas: { fillAlpha: "0", strokeWidth: "0.1" } }] }, { width: 100 });
    expect(out).toMatch(/<circle cx="50" cy="50" r="[\d.]+" fill="none" stroke="#[0-9a-f]{6}" stroke-width="10"\/>/);
  });

  it("honours the precision option and trims trailing zeros", () => {
    const spec: SceneSpec = { layers: [{ shape: "circle", formulas: { size: "1/3" } }] };
    expect(svg(one, spec, { width: 100 })).toContain('r="16.667"');
    expect(svg(one, spec, { width: 100, precision: 0 })).toContain('r="17"');
    expect(svg(one, spec, { width: 100, precision: 6 })).toContain('r="16.666667"');
  });

  it("never prints -0 or exponents", () => {
    const out = svg(createHexGrid(6, 6, "flat"), { layers: [{ shape: "polygon", formulas: { rotation: "pi" } }] }, { width: 300 });
    expect(out).not.toMatch(/-0[ ,"]/);
    expect(out).not.toMatch(/\de[+-]\d/); // an exponent always carries a sign in JavaScript ("1e-7"); hex colours like "52e052" do not match
  });

  it("rejects bad options", () => {
    const sc = scene(one, { layers: [] });
    for (const width of [0, -1, NaN, Infinity, 1e15, 1e21]) expect(() => renderSceneToSvg(one, sc, { width })).toThrow(RangeError);
    expect(() => renderSceneToSvg(one, sc, { width: 1e15 })).toThrow(/width/);
    for (const precision of [-1, 7, 1.5]) expect(() => renderSceneToSvg(one, sc, { precision })).toThrow(/precision/);
  });

  it("stops with a RangeError when the output would pass maxChars", () => {
    const sc = scene(createSquareGrid(10, 10), { layers: [{ shape: "polygon" }] });
    expect(() => renderSceneToSvg(createSquareGrid(10, 10), sc, { maxChars: 500 })).toThrow(/too large/);
  });
});

describe("xmlEscape", () => {
  it("escapes the five XML characters and drops characters XML 1.0 forbids", () => {
    expect(xmlEscape(`a<b>&"c'`)).toBe("a&lt;b&gt;&amp;&quot;c&apos;");
    expect(xmlEscape("a\u0001b\u000bc\u0000d")).toBe("abcd");
    expect(xmlEscape("tab\tand\nnewline")).toBe("tab\tand\nnewline");
  });
});

// ---------- structural comparison with the canvas renderer ----------

interface Paint {
  kind: "polygon" | "circle";
  paint: "fill" | "stroke";
  color: string;
  opacity: number;
  lineWidth?: number;
  geom: number[];
}

function colorOf(style: unknown): { color: string; opacity: number } {
  const m = /^hsl\((\S+) (\S+)% (\S+)% \/ (\S+)\)$/.exec(String(style));
  if (!m) throw new Error(`unexpected style ${String(style)}`);
  const [hue, saturation, lightness, alpha] = m.slice(1).map(Number);
  return { color: hslPartsToHex({ hue, saturation, lightness }), opacity: alpha };
}

/** Replay the canvas call log into fills and strokes with world coordinates (translate and rotate applied). */
function paintsFromCanvas(log: FakeCtx["log"]): Paint[] {
  const out: Paint[] = [];
  let tx = 0, ty = 0, rot = 0;
  let path: { op: string; args: number[] }[] = [];
  for (const e of log) {
    if (e.op === "translate") [tx, ty] = e.args;
    else if (e.op === "rotate") rot = e.args[0];
    else if (e.op === "beginPath") path = [];
    else if (e.op === "moveTo" || e.op === "lineTo" || e.op === "arc") path.push(e);
    else if (e.op === "fill" || e.op === "stroke") {
      const kind = path[0].op === "arc" ? "circle" : "polygon";
      const cos = Math.cos(rot), sin = Math.sin(rot);
      const geom = kind === "circle"
        ? [tx, ty, path[0].args[2]]
        : path.flatMap((p) => [tx + p.args[0] * cos - p.args[1] * sin, ty + p.args[0] * sin + p.args[1] * cos]);
      out.push({ kind, paint: e.op, ...colorOf(e.style), lineWidth: e.op === "stroke" ? e.lineWidth : undefined, geom });
    }
  }
  return out;
}

/** Read fills and strokes back out of the SVG text, in document order (a merged element is a fill, then a stroke). */
function paintsFromSvg(text: string): Paint[] {
  const out: Paint[] = [];
  for (const m of text.matchAll(/<(polygon|circle) ([^>]*?)\/>/g)) {
    const attrs: Record<string, string> = Object.fromEntries([...m[2].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]));
    const kind = m[1] as "polygon" | "circle";
    const geom = kind === "polygon" ? attrs.points.split(/[ ,]/).map(Number) : [attrs.cx, attrs.cy, attrs.r].map(Number);
    if (attrs.fill !== "none") out.push({ kind, paint: "fill", color: attrs.fill, opacity: Number(attrs["fill-opacity"] ?? 1), geom });
    if (attrs.stroke !== undefined) {
      out.push({ kind, paint: "stroke", color: attrs.stroke, opacity: Number(attrs["stroke-opacity"] ?? 1), lineWidth: Number(attrs["stroke-width"]), geom });
    }
  }
  return out;
}

const MATRIX: SceneSpec = {
  layers: [
    { shape: "polygon", formulas: { sides: "3 + x", size: "0.8", rotation: "u * pi / 3", fillHue: "u * 300", fillAlpha: "0.4 + 0.3 * v", strokeWidth: "0.1", strokeAlign: "0", strokeAlpha: "0.7", strokeHue: "v * 200" } },
    { shape: "polygon", formulas: { size: "0.6", fillAlpha: "0", strokeWidth: "0.08", strokeAlign: "0.5", strokeHue: "90" } },
    { shape: "polygon", formulas: { size: "0.5", fillAlpha: "0.8", strokeWidth: "0.1", strokeAlign: "1", strokeAlpha: "0.5", rotation: "1" } },
    { shape: "circle", formulas: { size: "0.7", fillAlpha: "0.5", strokeWidth: "0.15", strokeAlign: "1", visible: "u" } },
    { shape: "circle", formulas: { size: "0.9", fillAlpha: "0.3", strokeWidth: "0.2", strokeAlign: "0", strokeHue: "30" } },
  ],
};

describe("renderSceneToSvg matches the canvas renderer call for call", () => {
  const grids: [string, Grid][] = [
    ["square 3x2", createSquareGrid(3, 2)],
    ["hex flat 3x3", createHexGrid(3, 3, "flat")],
    ["hex pointy 3x3", createHexGrid(3, 3, "pointy")],
  ];

  it.each(grids)("%s: same fills and strokes, in the same order, with the same colours, opacity and widths", (_name, grid) => {
    const evaluated = scene(grid, MATRIX);
    const size = exportSize(grid, 600);
    const ctx = new FakeCtx();
    renderScene(ctx, grid, evaluated, size.width, size.height, { skipBackground: true });
    const want = paintsFromCanvas(ctx.log);
    const got = paintsFromSvg(renderSceneToSvg(grid, evaluated, { width: 600, transparent: true }));
    expect(want.length).toBeGreaterThan(20);
    expect(got).toHaveLength(want.length);
    want.forEach((w, i) => {
      const g = got[i];
      expect([g.kind, g.paint, g.color]).toEqual([w.kind, w.paint, w.color]);
      expect(g.opacity).toBeCloseTo(w.opacity, 4);
      if (w.lineWidth !== undefined) expect(Math.abs(g.lineWidth! - w.lineWidth)).toBeLessThan(0.0006);
      expect(g.geom).toHaveLength(w.geom.length);
      g.geom.forEach((v, j) => expect(Math.abs(v - w.geom[j])).toBeLessThan(0.0006));
    });
  });

  it("covers inward, centred and outward strokes with different radii", () => {
    const grid = createSquareGrid(1, 1);
    const radii = (align: string) => {
      const paints = paintsFromSvg(svg(grid, { layers: [{ shape: "circle", formulas: { size: "0.6", strokeWidth: "0.2", strokeAlign: align } }] }, { width: 100 }));
      return paints.map((p) => p.geom[2]);
    };
    expect(radii("0")).toEqual([30, 20]); // fill radius 30, stroke centre line 10 in
    expect(radii("0.5")).toEqual([30, 30]);
    expect(radii("1")).toEqual([30, 40]);
  });

  it("draws the same background colour as the canvas", () => {
    const grid = createSquareGrid(1, 1);
    const evaluated = scene(grid, { background: { hue: 220, saturation: 0.3, lightness: 0.08 }, layers: [] });
    const ctx = new FakeCtx();
    renderScene(ctx, grid, evaluated, 100, 100);
    const bg = colorOf(ctx.log[0].style);
    expect(renderSceneToSvg(grid, evaluated, { width: 100 })).toContain(`<rect width="100" height="100" fill="${bg.color}"/>`);
  });
});
