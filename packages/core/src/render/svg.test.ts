import { describe, expect, it } from "vitest";
import { exportSize } from "../export/size";
import { createHexGrid } from "../grid/hex";
import { createSquareGrid } from "../grid/square";
import type { Grid } from "../grid/types";
import { evaluateScene, type SceneSpec } from "../scene";
import { FakeCtx } from "../testing/fakeCtx";
import { hslPartsToHex } from "./color";
import { resolveGeometry } from "./geometry";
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

// ---------- the new shapes ----------

const sv = (g: Grid, sp: SceneSpec, o: SvgOptions = {}) => svg(g, sp, { ...o, transparent: true });

describe("renderSceneToSvg: oval, star, roundrect and ring", () => {
  const num = (text: string) => text.split(/[ ,]/).map(Number);
  const attrsOf = (tag: string, out: string): Record<string, string>[] =>
    [...out.matchAll(new RegExp(`<${tag} ([^>]*?)/>`, "g"))].map((m) => Object.fromEntries([...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]])));
  const spec = (shape: string, formulas: Record<string, string> = {}): SceneSpec => ({ layers: [{ shape, formulas: { size: "0.8", ...formulas } }] });

  it("writes an oval as an ellipse with the canvas half-sides", () => {
    const [e] = attrsOf("ellipse", sv(one, spec("oval", { aspect: "2" }), { width: 100 }));
    expect(e).toMatchObject({ cx: "50", cy: "50", rx: "40", ry: "20", fill: "#269dd9" });
    expect(e.transform).toBeUndefined();
  });

  it("rotates an oval and a roundrect with a transform about the cell centre", () => {
    const [e] = attrsOf("ellipse", sv(one, spec("oval", { aspect: "2", rotation: "pi / 2" }), { width: 100 }));
    expect(e.transform).toBe("rotate(90 50 50)");
    const [r] = attrsOf("rect", sv(one, spec("roundrect", { rotation: "pi / 4" }), { width: 100 }));
    expect(r.transform).toBe("rotate(45 50 50)");
  });

  it("writes a roundrect as a rect with rx and ry from the corner property, and none for corner 0", () => {
    const [r] = attrsOf("rect", sv(one, spec("roundrect", { aspect: "2", corner: "0.5" }), { width: 100 }));
    expect(r).toMatchObject({ x: "10", y: "30", width: "80", height: "40", rx: "10", ry: "10" });
    const [sharp] = attrsOf("rect", sv(one, spec("roundrect", { corner: "0" }), { width: 100 }));
    expect(sharp.rx).toBeUndefined();
    expect(sharp).toMatchObject({ x: "10", y: "10", width: "80", height: "80" });
  });

  it("writes a star as a polygon with 2 * sides vertices, outer first, pointing right", () => {
    const [p] = attrsOf("polygon", sv(one, spec("star", { sides: "5", innerRatio: "0.5" }), { width: 100 }));
    const pts = num(p.points);
    expect(pts).toHaveLength(20);
    expect(pts.slice(0, 4)).toEqual([90, 50, 50 + 20 * Math.cos(Math.PI / 5), 50 + 20 * Math.sin(Math.PI / 5)].map((v) => Number(v.toFixed(3))));
  });

  it("writes a ring as a path with two circles and the even-odd rule", () => {
    const [p] = attrsOf("path", sv(one, spec("ring", { innerRatio: "0.5" }), { width: 100 }));
    expect(p["fill-rule"]).toBe("evenodd");
    expect(p.d).toBe("M90 50A40 40 0 1 1 10 50A40 40 0 1 1 90 50ZM70 50A20 20 0 1 1 30 50A20 20 0 1 1 70 50Z");
  });

  it("is well formed XML for every shape, with and without stroke", () => {
    for (const shape of ["polygon", "circle", "oval", "star", "roundrect", "ring"]) {
      for (const align of ["0", "0.5", "1"]) {
        const out = sv(createSquareGrid(2, 2), spec(shape, { strokeWidth: "0.1", strokeAlign: align, rotation: "0.3", aspect: "1.5", corner: "0.3", innerRatio: "0.4" }), { width: 200 });
        const open = [...out.matchAll(/<([a-z]+)[^>]*?(\/?)>/g)].filter((m) => m[2] === "").map((m) => m[1]);
        const close = [...out.matchAll(/<\/([a-z]+)>/g)].map((m) => m[1]);
        expect(open.filter((t) => t !== "svg" && t !== "g").length).toBe(0);
        expect(close.sort()).toEqual(["g", "svg"].sort());
        expect(out).not.toMatch(/points=""|d=""|NaN|Infinity/);
        expect(out.match(/<(ellipse|rect|polygon|path|circle) /g)!.length).toBeGreaterThanOrEqual(4);
      }
    }
  });

  it("uses a separate stroke element for inward and outward strokes and one for centred, like the other shapes", () => {
    const count = (shape: string, align: string) =>
      (sv(one, spec(shape, { strokeWidth: "0.1", strokeAlign: align }), { width: 100 }).match(/<(ellipse|rect|polygon|path) /g) ?? []).length;
    for (const shape of ["oval", "roundrect", "star", "ring"]) {
      expect(count(shape, "0.5")).toBe(1);
      expect(count(shape, "0")).toBe(2);
      expect(count(shape, "1")).toBe(2);
    }
  });

  it("puts the stroke on the canvas stroke geometry (oval, roundrect, star, ring)", () => {
    const grid = createSquareGrid(1, 1);
    const formulas = { size: "0.6", aspect: "2", corner: "0.5", innerRatio: "0.4", strokeWidth: "0.1", strokeAlign: "1" };
    const values = (shape: string) => scene(grid, { layers: [{ shape, formulas }] }).layers[0].records[0].values;
    const g = (shape: string) => resolveGeometry(shape, values(shape), { cx: 0.5, cy: 0.5, width: 1, height: 1 } as never, 100, 100);
    const out = (shape: string) => sv(grid, { layers: [{ shape, formulas }] }, { width: 100 });

    const oval = g("oval");
    const [, os] = attrsOf("ellipse", out("oval"));
    expect([Number(os.rx), Number(os.ry), Number(os["stroke-width"])]).toEqual([oval.strokeHalfWidth, oval.strokeHalfHeight, oval.strokeWidth].map((v) => Number(v.toFixed(3))));

    const rr = g("roundrect");
    const [, rs] = attrsOf("rect", out("roundrect"));
    expect([Number(rs.width), Number(rs.height), Number(rs.rx)]).toEqual([2 * rr.strokeHalfWidth, 2 * rr.strokeHalfHeight, rr.strokeCornerRadius].map((v) => Number(v.toFixed(3))));

    const star = g("star");
    const [, ps] = attrsOf("polygon", out("star"));
    expect(num(ps.points)).toEqual(star.strokePoints.flatMap((p) => [50 + p.x, 50 + p.y]).map((v) => Number(v.toFixed(3))));

    const ring = g("ring");
    const [, rg] = attrsOf("path", out("ring"));
    expect(rg.d).toContain(`A${Number(ring.strokeRadius.toFixed(3))} `);
    expect(rg.d).toContain(`A${Number(ring.strokeHoleRadius.toFixed(3))} `);
  });
});

describe("renderSceneToSvg: custom polygons", () => {
  const TRI: [number, number][] = [[0, -1], [1, 1], [-1, 1]];
  const spec = (opts: { fillRule?: "nonzero" | "evenodd"; formulas?: Record<string, string> } = {}): SceneSpec => ({
    polygons: [{ name: "P", points: TRI, ...(opts.fillRule ? { fillRule: opts.fillRule } : {}) }],
    layers: [{ shape: "custom", polygon: "P", formulas: opts.formulas }],
  });
  const wrap = (body: string) =>
    head(100, 100) +
    '<rect width="100" height="100" fill="#121212"/>\n' +
    '<g data-layer="1" data-shape="custom" stroke-linejoin="miter" stroke-miterlimit="10">\n' +
    body +
    "</g>\n</svg>\n";

  it("writes the scaled points as a polygon, without fill-rule for nonzero", () => {
    expect(svg(one, spec(), { width: 100 })).toBe(
      wrap('<polygon points="50,14.645 85.355,85.355 14.645,85.355" fill="#269dd9"/>\n')
    );
    expect(svg(one, spec({ fillRule: "nonzero" }), { width: 100 })).toBe(svg(one, spec(), { width: 100 }));
  });

  it("adds fill-rule only for evenodd", () => {
    expect(svg(one, spec({ fillRule: "evenodd" }), { width: 100 })).toBe(
      wrap('<polygon points="50,14.645 85.355,85.355 14.645,85.355" fill="#269dd9" fill-rule="evenodd"/>\n')
    );
  });

  it("rotates the points about the cell centre", () => {
    const out = svg(one, spec({ formulas: { rotation: "pi" } }), { width: 100 });
    expect(out).toContain('points="50,85.355 14.645,14.645 85.355,14.645"');
  });

  it("writes a stroke polygon along the offset outline, without fill-rule on it", () => {
    const out = svg(one, spec({ fillRule: "evenodd", formulas: { strokeWidth: "0.1", strokeAlign: "1", strokeAlpha: "1" } }), { width: 100 });
    const polys = out.split("\n").filter((l) => l.startsWith("<polygon"));
    expect(polys).toHaveLength(2);
    expect(polys[0]).toContain('fill-rule="evenodd"');
    expect(polys[1]).toContain('fill="none"');
    expect(polys[1]).toContain('stroke-width="10"');
    expect(polys[1]).not.toContain("fill-rule");
    expect(polys[1]).not.toBe(polys[0]);
  });

  it("matches the canvas points and omits a degenerate polygon", () => {
    const grid = one;
    const s = scene(grid, spec());
    const g = resolveGeometry("custom", s.layers[0].records[0].values, s.layers[0].records[0].cell, 100, 100, s.layers[0].polygon);
    const expected = g.fillPoints.map((p) => `${Number((50 + p.x).toFixed(3))},${Number((50 + p.y).toFixed(3))}`).join(" ");
    expect(svg(grid, spec(), { width: 100 })).toContain(`points="${expected}"`);
    const empty = svg(grid, { polygons: [{ name: "P", points: [[0, 0], [0, 0], [0, 0]] }], layers: [{ shape: "custom", polygon: "P" }] }, { width: 100 });
    expect(empty).not.toContain("<polygon");
    expect(empty).not.toContain("NaN");
  });
});

describe("renderSceneToSvg: undrawn layers", () => {
  const spec = { layers: [{ shape: "circle" }, { shape: "polygon", hidden: true }, { shape: "oval" }] } as SceneSpec;
  it("writes no group for a hidden layer and keeps data-layer numbers aligned with layer positions", () => {
    const out = svg(one, spec, { width: 10 });
    expect(out).toContain('data-layer="1"');
    expect(out).not.toContain('data-layer="2"');
    expect(out).toContain('data-layer="3"');
  });
  it("writes a hidden layer the view filter lists", () => {
    const out = renderSceneToSvg(one, evaluateScene(one, spec, { seed: 1, visibleLayers: [1] }), { width: 10 });
    expect(out).toContain('data-layer="2"');
    expect(out).not.toContain('data-layer="1"');
  });
});
