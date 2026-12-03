# Generative Cell Canvas, Phase 1: Foundation Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** A working vertical slice: type one formula in a web page and see a still image of a square grid whose cell hue is driven by that formula.

**Architecture:** A framework-free `core` package (no DOM, no React) holds the formula engine, grid, pipeline and Canvas renderer. A thin `web` package (React + Vite) wires a textarea and a canvas to core. Formulas are parsed by mathjs, whitelisted, and compiled by our own tree-walker into plain JS functions.

**Tech Stack:** TypeScript, pnpm workspaces, Vitest, mathjs (parse only), React, Vite.

**Requires:** Node 22.12+ (see Phase 1 findings in the design doc), pnpm 12.

Per-task test counts below are the counts at the time each task was committed; the final core suite count is whatever `pnpm test` prints (114 at the end of Phase 1).

Design reference: `docs/plans/2026-12-02-generative-cell-canvas-design.md`

**Phase 1 scope notes**
- Only one cell property exists: `hue` (0-360). Registries, the other channels, strokes and hex come in Phase 2.
- Tailwind and CodeMirror are added in Phase 3 (UI). Phase 1 uses a plain textarea.
- `t` exists as a variable and is always 0.
- Core `tsconfig` deliberately omits the DOM lib so DOM types can't leak into core.
- mathjs nodes carry no source positions. Syntax errors take the position from mathjs's `(char N)` message. Unknown names are located by searching the source text for the identifier. This is approximate (first match) and good enough for editor markers.

---

### Task 1: Workspace scaffold

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.gitignore`
- Create: `packages/core/package.json`, `packages/core/tsconfig.json`, `packages/core/src/index.ts`
- Test: `packages/core/src/smoke.test.ts`

**Step 1: Check tooling**

Run: `node -v && pnpm -v`
Expected: Node 22.12+ and a pnpm version print. If pnpm is missing: `npm install -g pnpm`.

**Step 2: Create root files**

`package.json`:
```json
{
  "name": "generative-cell-canvas",
  "private": true,
  "type": "module",
  "packageManager": "pnpm@12.26.0",
  "engines": {
    "node": ">=22.12"
  },
  "scripts": {
    "test": "pnpm -r test",
    "typecheck": "pnpm -r typecheck",
    "dev": "pnpm --filter @gcc/web dev"
  },
  "devDependencies": {
    "typescript": "^7.0.2",
    "vitest": "^5.1.2"
  }
}
```

`pnpm-workspace.yaml`:
```yaml
packages:
  - "packages/*"
```

`tsconfig.base.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "skipLibCheck": true,
    "esModuleInterop": true,
    "noEmit": true
  }
}
```

`.gitignore`:
```
node_modules
dist
*.log
```

**Step 3: Create the core package**

`packages/core/package.json`:
```json
{
  "name": "@gcc/core",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "main": "src/index.ts",
  "types": "src/index.ts",
  "scripts": {
    "test": "vitest run",
    "typecheck": "tsc --noEmit -p ."
  }
}
```

`packages/core/tsconfig.json` (no DOM lib on purpose):
```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "lib": ["ES2022"] },
  "include": ["src"]
}
```

`packages/core/src/index.ts`:
```ts
export {};
```

**Step 4: Install dependencies**

Run:
```bash
pnpm add -D -w typescript vitest
pnpm --filter @gcc/core add mathjs
```
Expected: installs succeed, `pnpm-lock.yaml` created.

**Step 5: Write a smoke test**

`packages/core/src/smoke.test.ts`:
```ts
import { describe, it, expect } from "vitest";

describe("workspace", () => {
  it("runs tests", () => {
    expect(1 + 1).toBe(2);
  });
});
```

**Step 6: Run it**

Run: `pnpm --filter @gcc/core test`
Expected: 1 test passes.

**Step 7: Delete the smoke test and commit**

```bash
rm packages/core/src/smoke.test.ts
git add -A
git commit -m "chore: scaffold pnpm workspace with core package"
```

---

### Task 2: Seeded noise

**Files:**
- Create: `packages/core/src/formula/noise.ts`
- Test: `packages/core/src/formula/noise.test.ts`

**Step 1: Write the failing test**

`packages/core/src/formula/noise.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { createNoise } from "./noise";

describe("createNoise", () => {
  it("is deterministic for the same seed", () => {
    const a = createNoise(7);
    const b = createNoise(7);
    expect(a(1.3, 2.7)).toBe(b(1.3, 2.7));
  });

  it("differs between seeds", () => {
    const a = createNoise(1);
    const b = createNoise(2);
    let differs = false;
    for (let i = 0; i < 50; i++) {
      if (a(i * 0.7, i * 1.3) !== b(i * 0.7, i * 1.3)) differs = true;
    }
    expect(differs).toBe(true);
  });

  it("stays within 0..1", () => {
    const n = createNoise(3);
    for (let i = 0; i < 500; i++) {
      const v = n(i * 0.37, i * 0.91);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it("is continuous", () => {
    const n = createNoise(5);
    expect(Math.abs(n(0.5, 0.5) - n(0.5001, 0.5))).toBeLessThan(0.01);
  });
});
```

**Step 2: Run to verify it fails**

Run: `pnpm --filter @gcc/core test noise`
Expected: FAIL, cannot resolve `./noise`.

**Step 3: Implement**

`packages/core/src/formula/noise.ts`:
```ts
/** Hash an integer lattice point to a number in 0..1. */
function hash(ix: number, iy: number, seed: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}

/** Seeded 2D value noise, smoothly interpolated, output range 0..1. */
export function createNoise(seed: number): (x: number, y: number) => number {
  return (x, y) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = hash(x0, y0, seed);
    const b = hash(x0 + 1, y0, seed);
    const c = hash(x0, y0 + 1, seed);
    const d = hash(x0 + 1, y0 + 1, seed);
    const top = a + (b - a) * sx;
    const bottom = c + (d - c) * sx;
    return top + (bottom - top) * sy;
  };
}
```

**Step 4: Run to verify it passes**

Run: `pnpm --filter @gcc/core test noise`
Expected: 4 tests pass.

**Step 5: Commit**

```bash
git add packages/core/src/formula/noise.ts packages/core/src/formula/noise.test.ts
git commit -m "feat(core): add seeded 2D value noise"
```

---

### Task 3: Function library

**Files:**
- Create: `packages/core/src/formula/functions.ts`
- Test: `packages/core/src/formula/functions.test.ts`

**Step 1: Write the failing test**

`packages/core/src/formula/functions.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { createFunctions } from "./functions";

describe("createFunctions", () => {
  const f = createFunctions(1);

  it("exposes the whitelist", () => {
    expect(Object.keys(f).sort()).toEqual(
      ["abs", "ceil", "clamp", "cos", "floor", "max", "min", "mix", "mod", "noise", "pow", "sin", "smoothstep", "sqrt", "tan"].sort()
    );
  });

  it("mix interpolates", () => {
    expect(f.mix(0, 10, 0.5)).toBe(5);
  });

  it("clamp limits", () => {
    expect(f.clamp(5, 0, 1)).toBe(1);
    expect(f.clamp(-5, 0, 1)).toBe(0);
    expect(f.clamp(0.5, 0, 1)).toBe(0.5);
  });

  it("smoothstep eases between edges", () => {
    expect(f.smoothstep(0, 1, -1)).toBe(0);
    expect(f.smoothstep(0, 1, 2)).toBe(1);
    expect(f.smoothstep(0, 1, 0.5)).toBe(0.5);
  });

  it("mod is always non-negative for positive divisors", () => {
    expect(f.mod(-1, 3)).toBe(2);
    expect(f.mod(7, 3)).toBe(1);
  });

  it("noise uses the seed", () => {
    expect(createFunctions(1).noise(0.4, 0.8)).toBe(createFunctions(1).noise(0.4, 0.8));
  });
});
```

**Step 2: Run to verify it fails**

Run: `pnpm --filter @gcc/core test functions`
Expected: FAIL, cannot resolve `./functions`.

**Step 3: Implement**

`packages/core/src/formula/functions.ts`:
```ts
import { createNoise } from "./noise";

export type FormulaFunctions = Record<string, (...args: number[]) => number>;

/**
 * The whitelist of functions formulas may call.
 * Every entry must later get a GLSL equivalent (WebGL phase).
 * Argument counts are not checked: a wrong count yields NaN, which the
 * pipeline replaces with the property default.
 */
export function createFunctions(seed: number): FormulaFunctions {
  return {
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    abs: Math.abs,
    floor: Math.floor,
    ceil: Math.ceil,
    sqrt: Math.sqrt,
    pow: Math.pow,
    min: Math.min,
    max: Math.max,
    mod: (a, b) => ((a % b) + b) % b,
    mix: (a, b, k) => a + (b - a) * k,
    clamp: (x, lo, hi) => Math.min(Math.max(x, lo), hi),
    smoothstep: (e0, e1, x) => {
      const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
      return t * t * (3 - 2 * t);
    },
    noise: createNoise(seed),
  };
}
```

**Step 4: Run to verify it passes**

Run: `pnpm --filter @gcc/core test functions`
Expected: 6 tests pass.

**Step 5: Commit**

```bash
git add packages/core/src/formula/functions.ts packages/core/src/formula/functions.test.ts
git commit -m "feat(core): add whitelisted formula functions"
```

---

### Task 4: Formula compiler

**Files:**
- Create: `packages/core/src/formula/compile.ts`
- Modify: `packages/core/src/formula/functions.ts` (add `FUNCTION_ARITY`)
- Test: `packages/core/src/formula/compile.test.ts`, `packages/core/src/formula/functions.test.ts`

**Amendment from the Task 3 review: the compiler enforces argument counts.**
JS `Math.min(1)` and `sin(1, 2)` run fine, but GLSL requires exact counts, so a formula that works on the CPU could fail to compile in the later WebGL phase. `FUNCTION_ARITY` in `functions.ts` is the single source of truth. Do this first as Step 0.

*Added after the Task 4 review:* the compiler rejects method-call syntax (`x.sin(1)`), and converts stack overflows (`RangeError`) into a `FormulaError`.

**Step 0: Add the arity table (test first)**

Append to `packages/core/src/formula/functions.test.ts` (inside the file, as its own `describe`; add `FUNCTION_ARITY` to the import):
```ts
describe("FUNCTION_ARITY", () => {
  it("has an entry for exactly the whitelisted functions", () => {
    expect(Object.keys(FUNCTION_ARITY).sort()).toEqual(Object.keys(createFunctions(1)).sort());
  });

  it("matches the GLSL signatures", () => {
    expect(FUNCTION_ARITY).toMatchObject({ sin: 1, pow: 2, min: 2, max: 2, mod: 2, noise: 2, mix: 3, clamp: 3, smoothstep: 3 });
  });
});
```
Run it, see it fail, then append to `functions.ts`:
```ts
/** Exact argument count of every whitelisted function (matches GLSL). The compiler enforces it. */
export const FUNCTION_ARITY: Record<string, number> = {
  sin: 1, cos: 1, tan: 1, abs: 1, floor: 1, ceil: 1, sqrt: 1,
  pow: 2, min: 2, max: 2, mod: 2, noise: 2,
  mix: 3, clamp: 3, smoothstep: 3,
};
```
Run the functions tests until green, then continue with Step 1. Commit this together with the compiler.

**Step 1: Write the failing test**

`packages/core/src/formula/compile.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { compileFormula, FormulaError } from "./compile";
import { createFunctions } from "./functions";

const options = {
  variables: ["x", "y", "u", "v", "r", "theta", "t"],
  functions: createFunctions(1),
};
const scope = { x: 3, y: 1, u: 0.5, v: 0.25, r: 0, theta: 0, t: 0 };
const run = (src: string) => compileFormula(src, options)(scope);

describe("compileFormula", () => {
  it("evaluates arithmetic with precedence", () => {
    expect(run("1 + 2 * 3")).toBe(7);
  });

  it("handles parentheses, powers and unary minus", () => {
    expect(run("(1 + 2) * 3")).toBe(9);
    expect(run("2 ^ 3")).toBe(8);
    expect(run("-x")).toBe(-3);
    expect(run("-(-x)")).toBe(3);
  });

  it("reads variables", () => {
    expect(run("x * 2 + y")).toBe(7);
  });

  it("knows pi and e", () => {
    expect(run("pi")).toBe(Math.PI);
    expect(run("e")).toBe(Math.E);
  });

  it("calls whitelisted functions", () => {
    expect(run("mix(0, 10, 0.5)")).toBe(5);
    expect(run("clamp(x, 0, 1)")).toBe(1);
  });

  it("supports the % operator as mod", () => {
    expect(run("7 % 3")).toBe(1);
  });

  it("rejects unknown functions with a position", () => {
    try {
      run("1 + evil(2)");
      throw new Error("expected throw");
    } catch (err) {
      expect(err).toBeInstanceOf(FormulaError);
      const fe = err as FormulaError;
      expect(fe.message).toMatch(/unknown function/i);
      expect(fe.start).toBe(4);
    }
  });

  it("rejects unknown variables with a position", () => {
    try {
      run("x + zz");
      throw new Error("expected throw");
    } catch (err) {
      expect(err).toBeInstanceOf(FormulaError);
      expect((err as FormulaError).start).toBe(4);
    }
  });

  it("reports syntax errors as FormulaError", () => {
    expect(() => run("1 +")).toThrow(FormulaError);
  });

  it("rejects unsupported syntax", () => {
    expect(() => run("x = 3")).toThrow(FormulaError);
    expect(() => run("[1, 2]")).toThrow(FormulaError);
    expect(() => run('"hi"')).toThrow(FormulaError);
  });

  it("cannot reach globals through names", () => {
    expect(() => run("constructor")).toThrow(FormulaError);
    expect(() => run("constructor(1)")).toThrow(FormulaError);
    expect(() => run("toString(1)")).toThrow(FormulaError);
    expect(() => run("__proto__")).toThrow(FormulaError);
  });

  it("enforces argument counts", () => {
    expect(() => run("sin(1, 2)")).toThrow(/takes 1 argument, got 2/);
    expect(() => run("min(1)")).toThrow(/takes 2 arguments, got 1/);
    expect(() => run("mix(1, 2)")).toThrow(/takes 3 arguments, got 2/);
    expect(() => run("sin()")).toThrow(FormulaError);
    expect(run("min(1, 2)")).toBe(1);
  });

  it("follows mathematical precedence and associativity", () => {
    expect(run("-x^2")).toBe(-9);
    expect(run("x^-1")).toBe(1 / 3);
    expect(run("2^3^2")).toBe(512);
  });

  it("handles implicit multiplication and division by zero", () => {
    expect(run("2x")).toBe(6);
    expect(run("1/0")).toBe(Infinity);
  });

  it("rejects code-injection attempts", () => {
    for (const src of ["x; process.exit()", 'constructor.constructor("return 1")()', "a.b", "x[0]", "`1`", "1;2"]) {
      expect(() => run(src), src).toThrow(FormulaError);
    }
  });

  it("reports sensible positions for syntax errors", () => {
    const at = (src: string) => {
      try {
        run(src);
      } catch (err) {
        return (err as FormulaError).start;
      }
      return -1;
    };
    expect(at("1 +")).toBe(3);
    expect(at("(1 + 2")).toBe(6);
  });

  it("rejects method-call syntax", () => {
    for (const src of ["x.sin(1)", "sin.cos(1)", "zz.sin(1)", "(1 + 2).sin(1)"]) {
      expect(() => run(src), src).toThrow(FormulaError);
    }
    expect(run("sin(0)")).toBe(0);
  });

  it("turns stack overflows into FormulaError", () => {
    const inputs = ["1+".repeat(20000) + "1", "-".repeat(5000) + "x", "(".repeat(5000) + "1" + ")".repeat(5000)];
    for (const src of inputs) {
      let caught: unknown;
      try {
        run(src);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(FormulaError);
      expect((caught as FormulaError).message).toMatch(/too long or too deeply nested/);
    }
  });
});
```

**Step 2: Run to verify it fails**

Run: `pnpm --filter @gcc/core test compile`
Expected: FAIL, cannot resolve `./compile`.

**Step 3: Implement**

`packages/core/src/formula/compile.ts`:
```ts
import { parse } from "mathjs";
import { FUNCTION_ARITY, type FormulaFunctions } from "./functions";

export type Scope = Record<string, number>;
export type CompiledFormula = (scope: Scope) => number;

export interface CompileOptions {
  /** Variable names formulas may read (built-ins plus slider names). */
  variables: string[];
  functions: FormulaFunctions;
}

export class FormulaError extends Error {
  constructor(message: string, public start: number, public end: number) {
    super(message);
    this.name = "FormulaError";
  }
}

const CONSTANTS: Record<string, number> = { pi: Math.PI, e: Math.E };

// Minimal view of the mathjs node fields we use.
interface Node {
  type: string;
  value?: unknown;
  name?: string;
  op?: string;
  args?: Node[];
  fn?: Node;
  content?: Node;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Find the first whole-word occurrence of `name` in the source. */
function locate(source: string, name: string): { start: number; end: number } {
  const m = new RegExp(`(?<![\\w])${escapeRegExp(name)}(?![\\w])`).exec(source);
  if (!m) return { start: 0, end: source.length };
  return { start: m.index, end: m.index + name.length };
}

function syntaxError(source: string, err: unknown): FormulaError {
  const message = err instanceof Error ? err.message : String(err);
  const m = /\(char (\d+)\)/.exec(message);
  const pos = m ? Math.max(0, Number(m[1]) - 1) : 0;
  return new FormulaError(message.replace(/\s*\(char \d+\)/, ""), pos, Math.min(pos + 1, source.length));
}

function generate(node: Node, source: string, opts: CompileOptions): string {
  const g = (n: Node) => generate(n, source, opts);
  const fail = (msg: string, name?: string): never => {
    const { start, end } = name ? locate(source, name) : { start: 0, end: source.length };
    throw new FormulaError(msg, start, end);
  };

  switch (node.type) {
    case "ConstantNode":
      if (typeof node.value !== "number") return fail("Only numbers are allowed");
      return `(${node.value})`;

    case "SymbolNode": {
      const name = node.name as string;
      if (Object.hasOwn(CONSTANTS, name)) return `(${CONSTANTS[name]})`;
      if (opts.variables.includes(name)) return `s[${JSON.stringify(name)}]`;
      return fail(`Unknown variable '${name}'`, name);
    }

    case "ParenthesisNode":
      return g(node.content as Node);

    case "OperatorNode": {
      const args = (node.args as Node[]).map(g);
      const op = node.op as string;
      if (args.length === 1 && (op === "-" || op === "+")) return `(${op}${args[0]})`;
      if (args.length === 2) {
        if (op === "+" || op === "-" || op === "*" || op === "/") return `(${args[0]} ${op} ${args[1]})`;
        if (op === "^") return `Math.pow(${args[0]}, ${args[1]})`;
        if (op === "%") return `f["mod"](${args[0]}, ${args[1]})`;
      }
      return fail(`Unsupported operator '${op}'`);
    }

    case "FunctionNode": {
      if (node.fn?.type !== "SymbolNode") return fail("Unsupported syntax (method call)");
      const name = (node.fn as Node).name as string;
      if (!Object.hasOwn(opts.functions, name)) return fail(`Unknown function '${name}'`, name);
      const args = (node.args as Node[]).map(g);
      const arity = FUNCTION_ARITY[name];
      if (arity !== undefined && args.length !== arity) {
        return fail(`'${name}' takes ${arity} argument${arity === 1 ? "" : "s"}, got ${args.length}`, name);
      }
      return `f[${JSON.stringify(name)}](${args.join(", ")})`;
    }

    default:
      return fail(`Unsupported syntax (${node.type})`);
  }
}

/**
 * Parse a formula with mathjs, validate it against the whitelist, and compile
 * it to a plain JS function. Only whitelisted names are ever emitted into the
 * generated code, so user text can never inject JS.
 */
export function compileFormula(source: string, opts: CompileOptions): CompiledFormula {
  const tooDeep = () => new FormulaError("Formula is too long or too deeply nested", 0, source.length);
  let root: Node;
  try {
    root = parse(source) as unknown as Node;
  } catch (err) {
    throw err instanceof RangeError ? tooDeep() : syntaxError(source, err);
  }
  try {
    const body = generate(root, source, opts);
    const factory = new Function("f", `return function (s) { return ${body}; };`) as (
      f: FormulaFunctions
    ) => CompiledFormula;
    return factory(opts.functions);
  } catch (err) {
    throw err instanceof RangeError ? tooDeep() : err;
  }
}
```

**Step 4: Run to verify it passes**

Run: `pnpm --filter @gcc/core test compile`
Expected: all tests pass.

If a test fails because mathjs reports a different operator string or node shape, print the tree to check: `node -e "const m=require('mathjs');console.log(JSON.stringify(m.parse('7 % 3'),null,1))"` run from `packages/core`, then adjust `generate`.

**Step 5: Commit**

```bash
git add packages/core/src/formula/compile.ts packages/core/src/formula/compile.test.ts
git commit -m "feat(core): compile whitelisted mathjs formulas to JS"
```

---

### Task 5: Square grid

**Files:**
- Create: `packages/core/src/grid/types.ts`, `packages/core/src/grid/square.ts`
- Test: `packages/core/src/grid/square.test.ts`, `packages/core/src/testing/gridContract.ts` (shared grid contract helper)

**Step 1: Write the failing test**

`packages/core/src/testing/gridContract.ts` (test utility, not exported from index files):
```ts
import { expect } from "vitest";
import type { Grid } from "../grid/types";

const EPS = 1e-9;

/** Test utility: asserts the invariants every Grid implementation must satisfy. */
export function expectGridContract(grid: Grid): void {
  const cells = grid.cells();
  expect(cells).toHaveLength(grid.cols * grid.rows);

  const seen = new Set<string>();
  let prevRow = -1;
  let prevCol = -1;
  for (const c of cells) {
    const key = `${c.col},${c.row}`;
    expect(seen.has(key), `duplicate cell ${key}`).toBe(false);
    seen.add(key);

    expect(c.width).toBeGreaterThan(0);
    expect(c.height).toBeGreaterThan(0);
    expect(c.cx - c.width / 2).toBeGreaterThanOrEqual(-EPS);
    expect(c.cy - c.height / 2).toBeGreaterThanOrEqual(-EPS);
    expect(c.cx + c.width / 2).toBeLessThanOrEqual(grid.width + EPS);
    expect(c.cy + c.height / 2).toBeLessThanOrEqual(grid.height + EPS);

    // Row-major: row never decreases; within a row, col strictly increases.
    expect(c.row).toBeGreaterThanOrEqual(prevRow);
    if (c.row === prevRow) expect(c.col).toBeGreaterThan(prevCol);
    prevRow = c.row;
    prevCol = c.col;
  }
}
```

`packages/core/src/grid/square.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { createSquareGrid, MAX_CELLS } from "./square";
import { expectGridContract } from "../testing/gridContract";

describe("createSquareGrid", () => {
  const grid = createSquareGrid(3, 2);

  it("reports its extent in grid units", () => {
    expect(grid.cols).toBe(3);
    expect(grid.rows).toBe(2);
    expect(grid.width).toBe(3);
    expect(grid.height).toBe(2);
  });

  it("lists cells row by row", () => {
    const cells = grid.cells();
    expect(cells).toHaveLength(6);
    expect(cells[0]).toEqual({ col: 0, row: 0, cx: 0.5, cy: 0.5, width: 1, height: 1 });
    expect(cells[2]).toEqual({ col: 2, row: 0, cx: 2.5, cy: 0.5, width: 1, height: 1 });
    expect(cells[5]).toEqual({ col: 2, row: 1, cx: 2.5, cy: 1.5, width: 1, height: 1 });
  });

  it("yields cols * rows cells for a non-square grid", () => {
    const wide = createSquareGrid(5, 2);
    expect(wide.cells()).toHaveLength(10);
    expect(wide.width).toBe(5);
    expect(wide.height).toBe(2);
  });

  it("returns a fresh array each call that callers can mutate safely", () => {
    const first = grid.cells();
    first.length = 0;
    const second = grid.cells();
    expect(second).toHaveLength(6);
    expect(second[0]).toEqual({ col: 0, row: 0, cx: 0.5, cy: 0.5, width: 1, height: 1 });

    const third = grid.cells();
    third[1].cx = 99;
    expect(grid.cells()[1].cx).toBe(1.5);
  });

  describe("dimension validation", () => {
    const bad: [number, number][] = [
      [0, 3], [3, 0],
      [-1, 3], [3, -1],
      [2.5, 3], [3, 2.5],
      [NaN, 3], [3, NaN],
      [Infinity, 3], [3, Infinity],
    ];
    it.each(bad)("rejects %s x %s", (cols, rows) => {
      expect(() => createSquareGrid(cols, rows)).toThrow(RangeError);
      expect(() => createSquareGrid(cols, rows)).toThrow(/positive integers/);
    });

    it("rejects grids above the cell cap with a message naming the limit", () => {
      const run = () => createSquareGrid(MAX_CELLS, 2);
      expect(run).toThrow(RangeError);
      expect(run).toThrow("2,000,000");
      expect(run).not.toThrow(/positive integers/);
    });

    it("does not name the cap for invalid dimensions", () => {
      expect(() => createSquareGrid(0, 3)).not.toThrow(/2,000,000/);
    });

    it("accepts a grid with exactly MAX_CELLS cells", () => {
      expect(2000 * 1000).toBe(MAX_CELLS);
      expect(() => createSquareGrid(2000, 1000)).not.toThrow();
    });
  });

  describe("grid contract", () => {
    it.each([[1, 1], [1, 7], [7, 1], [3, 2], [100, 100]])("holds for %s x %s", (cols, rows) => {
      expectGridContract(createSquareGrid(cols, rows));
    });
  });
});
```

**Step 2: Run to verify it fails**

Run: `pnpm --filter @gcc/core test square`
Expected: FAIL, cannot resolve `./square`.

**Step 3: Implement**

`packages/core/src/grid/types.ts`:
```ts
/** One cell: its grid index, center point and bounding box, in grid units. */
export interface Cell {
  col: number;
  row: number;
  cx: number;
  cy: number;
  width: number;
  height: number;
}

/**
 * A grid yields cells by center point. Renderers and the pipeline only use
 * this interface, so square and hex grids are interchangeable.
 */
export interface Grid {
  readonly cols: number;
  readonly rows: number;
  /**
   * Total extent in grid units. The extent starts at 0 and contains every
   * cell bounding box: for every cell, 0 <= cx - width/2 and
   * cx + width/2 <= grid.width (likewise for y with height). Consumers rely
   * on this: the pipeline computes u = cx / grid.width and the renderer
   * scales by pixelWidth / grid.width.
   */
  readonly width: number;
  readonly height: number;
  /**
   * Returns a fresh, mutable array on every call, in row-major order (row by
   * row, columns left to right). Call once per render and reuse the array.
   */
  cells(): Cell[];
}
```

`packages/core/src/grid/square.ts`:
```ts
import type { Cell, Grid } from "./types";

/** Upper bound on cols * rows, to prevent runaway allocation in cells(). */
export const MAX_CELLS = 2_000_000;

/** Unit cells, origin top-left, row-major order; throws RangeError for invalid or oversized dimensions. */
export function createSquareGrid(cols: number, rows: number): Grid {
  if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols <= 0 || rows <= 0) {
    throw new RangeError(`Grid dimensions must be positive integers (got ${cols} x ${rows})`);
  }
  if (cols * rows > MAX_CELLS) {
    throw new RangeError(
      `Grid too large: ${cols} x ${rows} exceeds the ${MAX_CELLS.toLocaleString("en-US")} cell limit`,
    );
  }
  return {
    cols,
    rows,
    width: cols,
    height: rows,
    cells(): Cell[] {
      const out: Cell[] = [];
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          out.push({ col, row, cx: col + 0.5, cy: row + 0.5, width: 1, height: 1 });
        }
      }
      return out;
    },
  };
}
```

**Step 4: Run to verify it passes**

Run: `pnpm --filter @gcc/core test square`
Expected: 22 tests pass.

**Step 5: Commit**

```bash
git add packages/core/src/grid packages/core/src/testing
git commit -m "feat(core): add grid interface and square grid"
```

---

### Task 6: Pipeline

**Files:**
- Create: `packages/core/src/pipeline.ts`
- Test: `packages/core/src/pipeline.test.ts`

**Step 1: Write the failing test**

`packages/core/src/pipeline.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { evaluateGrid, PipelineError, PROPERTY_DEFAULTS } from "./pipeline";
import { FormulaError } from "./formula/compile";
import { createSquareGrid } from "./grid/square";

const grid = createSquareGrid(2, 2);

describe("evaluateGrid", () => {
  it("evaluates a formula per cell, row by row", () => {
    const records = evaluateGrid(grid, { formulas: { hue: "x * 90 + y * 10" }, seed: 1 });
    expect(records.map((r) => r.values.hue)).toEqual([0, 90, 10, 100]);
  });

  it("provides normalized u, v from the cell center", () => {
    const records = evaluateGrid(grid, { formulas: { hue: "u * 100" }, seed: 1 });
    expect(records.map((r) => r.values.hue)).toEqual([25, 75, 25, 75]);
    const vs = evaluateGrid(grid, { formulas: { hue: "v * 100" }, seed: 1 });
    expect(vs.map((r) => r.values.hue)).toEqual([25, 25, 75, 75]);
  });

  it("provides polar r and theta around the center", () => {
    const records = evaluateGrid(createSquareGrid(1, 1), { formulas: { hue: "r" }, seed: 1 });
    expect(records[0].values.hue).toBeCloseTo(0);
  });

  it("gives r and theta distinct values on an off-center grid", () => {
    const rs = evaluateGrid(grid, { formulas: { hue: "r" }, seed: 1 });
    for (const rec of rs) expect(rec.values.hue).toBeCloseTo(Math.hypot(0.25, 0.25));
    const thetas = evaluateGrid(grid, { formulas: { hue: "theta" }, seed: 1 });
    const expected = [-3 * Math.PI / 4, -Math.PI / 4, 3 * Math.PI / 4, Math.PI / 4];
    thetas.forEach((rec, i) => expect(rec.values.hue).toBeCloseTo(expected[i]));
  });

  it("holds t at 0", () => {
    const records = evaluateGrid(grid, { formulas: { hue: "t + 5" }, seed: 1 });
    expect(records.every((r) => r.values.hue === 5)).toBe(true);
  });

  it("exposes sliders as variables", () => {
    const records = evaluateGrid(grid, { formulas: { hue: "k * 2" }, seed: 1, sliders: { k: 10 } });
    expect(records.every((r) => r.values.hue === 20)).toBe(true);
  });

  it("rejects invalid or reserved slider names", () => {
    // Slider names are user input and go straight into the variable list.
    for (const name of ["a b", "1a", 'a"b', "pi", "e", "x", "t", "constructor", "__proto__", "prototype"]) {
      expect(() => evaluateGrid(grid, { formulas: {}, seed: 1, sliders: { [name]: 1 } })).toThrow(/slider name/i);
    }
  });

  it("uses the default when a formula is missing or blank", () => {
    expect(evaluateGrid(grid, { formulas: {}, seed: 1 })[0].values.hue).toBe(0);
    expect(evaluateGrid(grid, { formulas: { hue: "  " }, seed: 1 })[0].values.hue).toBe(0);
  });

  it("falls back to the default for non-finite results", () => {
    const records = evaluateGrid(grid, { formulas: { hue: "1 / 0" }, seed: 1 });
    expect(records.every((r) => r.values.hue === 0)).toBe(true);
  });

  it("falls back to the default for NaN results", () => {
    const records = evaluateGrid(grid, { formulas: { hue: "sqrt(-1)" }, seed: 1 });
    expect(records.every((r) => r.values.hue === 0)).toBe(true);
  });

  it("rejects unknown properties", () => {
    expect(() => evaluateGrid(grid, { formulas: { sparkle: "1" }, seed: 1 })).toThrow(/unknown property/i);
  });

  it("propagates FormulaError", () => {
    expect(() => evaluateGrid(grid, { formulas: { hue: "nope" }, seed: 1 })).toThrow(/unknown variable/i);
  });

  it("reports formula errors even on a 1x1 grid, and for undefined sliders", () => {
    const one = createSquareGrid(1, 1);
    expect(() => evaluateGrid(one, { formulas: { hue: "1 +" }, seed: 1 })).toThrow();
    expect(() => evaluateGrid(one, { formulas: { hue: "k * 2" }, seed: 1 })).toThrow(/unknown variable/i);
  });

  it("depends on the seed", () => {
    const big = createSquareGrid(8, 8);
    const hues = (seed: number) =>
      evaluateGrid(big, { formulas: { hue: "noise(u * 5, v * 5) * 360" }, seed }).map((r) => r.values.hue);
    expect(hues(1)).not.toEqual(hues(2));
    expect(hues(1)).toEqual(hues(1));
  });

  it("does not mutate its inputs", () => {
    const formulas = { hue: "k * 2" };
    const sliders = { k: 10 };
    evaluateGrid(grid, { formulas, seed: 1, sliders });
    expect(formulas).toEqual({ hue: "k * 2" });
    expect(sliders).toEqual({ k: 10 });
  });
  it("reports non-finite fallbacks through onNonFinite", () => {
    const calls: unknown[][] = [];
    const onNonFinite = (...args: unknown[]) => calls.push(args);
    evaluateGrid(grid, { formulas: { hue: "sqrt(-1)" }, seed: 1, onNonFinite });
    expect(calls).toEqual([["hue", 4, 4]]);
    calls.length = 0;
    evaluateGrid(grid, { formulas: { hue: "1 / (x - 1)" }, seed: 1, onNonFinite });
    expect(calls).toEqual([["hue", 2, 4]]);
  });

  it("does not call onNonFinite for finite results, blank formulas, or when omitted", () => {
    let calls = 0;
    const onNonFinite = () => { calls++; };
    evaluateGrid(grid, { formulas: { hue: "x + y" }, seed: 1, onNonFinite });
    evaluateGrid(grid, { formulas: {}, seed: 1, onNonFinite });
    expect(calls).toBe(0);
    expect(() => evaluateGrid(grid, { formulas: { hue: "1 / 0" }, seed: 1 })).not.toThrow();
  });

  it("throws PipelineError with kind and name for bad slider names", () => {
    for (const name of ["a b", "pi", "sin", "noise", "mix"]) {
      try {
        evaluateGrid(grid, { formulas: {}, seed: 1, sliders: { [name]: 1 } });
        expect.unreachable();
      } catch (err) {
        expect(err).toBeInstanceOf(PipelineError);
        expect((err as PipelineError).kind).toBe("slider");
        expect((err as PipelineError).name).toBe("PipelineError");
        expect((err as PipelineError).propertyName).toBe(name);
      }
    }
  });

  it("reserves function names, with the reserved message", () => {
    for (const name of ["sin", "noise", "mix"]) {
      expect(() => evaluateGrid(grid, { formulas: {}, seed: 1, sliders: { [name]: 1 } })).toThrow(/reserved/i);
    }
  });

  it("throws PipelineError kind property for unknown properties", () => {
    try {
      evaluateGrid(grid, { formulas: { sparkle: "1" }, seed: 1 });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(PipelineError);
      expect((err as PipelineError).kind).toBe("property");
      expect((err as PipelineError).propertyName).toBe("sparkle");
    }
  });

  it("does not wrap FormulaError in PipelineError", () => {
    try {
      evaluateGrid(grid, { formulas: { hue: "nope" }, seed: 1 });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(FormulaError);
      expect(err).not.toBeInstanceOf(PipelineError);
    }
  });

  it("validates slider values", () => {
    for (const bad of [NaN, Infinity, "5", null, undefined]) {
      try {
        evaluateGrid(grid, { formulas: {}, seed: 1, sliders: { k: bad as unknown as number } });
        expect.unreachable();
      } catch (err) {
        expect(err).toBeInstanceOf(PipelineError);
        expect((err as PipelineError).kind).toBe("slider");
        expect((err as PipelineError).propertyName).toBe("k");
        expect((err as Error).message).toMatch(/Slider .k. must be a finite number/);
      }
    }
  });

  it("treats missing formulas, and null or undefined formula values, as blank", () => {
    const none = { seed: 1 } as unknown as Parameters<typeof evaluateGrid>[1];
    expect(evaluateGrid(grid, none)[0].values.hue).toBe(0);
    const nul = { formulas: null, seed: 1 } as unknown as Parameters<typeof evaluateGrid>[1];
    expect(evaluateGrid(grid, nul)[0].values.hue).toBe(0);
    const vals = { formulas: { hue: undefined }, seed: 1 } as unknown as Parameters<typeof evaluateGrid>[1];
    expect(evaluateGrid(grid, vals)[0].values.hue).toBe(0);
    const nv = { formulas: { hue: null }, seed: 1 } as unknown as Parameters<typeof evaluateGrid>[1];
    expect(evaluateGrid(grid, nv)[0].values.hue).toBe(0);
  });

  it("rejects non-text formula values and non-object formulas", () => {
    for (const formulas of [{ hue: 5 }, { hue: {} }, { hue: ["1"] }, "hue", [], 5]) {
      try {
        evaluateGrid(grid, { formulas, seed: 1 } as unknown as Parameters<typeof evaluateGrid>[1]);
        expect.unreachable();
      } catch (err) {
        expect(err).toBeInstanceOf(PipelineError);
        expect((err as PipelineError).kind).toBe("formulas");
      }
    }
    expect(() => evaluateGrid(grid, { formulas: { hue: 5 } as unknown as Record<string, string>, seed: 1 })).toThrow(
      /Formula for .hue. must be text/,
    );
  });

  it("freezes PROPERTY_DEFAULTS", () => {
    expect(Object.isFrozen(PROPERTY_DEFAULTS)).toBe(true);
    expect(() => {
      (PROPERTY_DEFAULTS as Record<string, number>).hue = 5;
    }).toThrow();
  });

  it("computes exact u, v, r, theta on a non-square grid", () => {
    const g = createSquareGrid(3, 2);
    const u = evaluateGrid(g, { formulas: { hue: "u" }, seed: 1 }).map((r) => r.values.hue);
    const v = evaluateGrid(g, { formulas: { hue: "v" }, seed: 1 }).map((r) => r.values.hue);
    const us = [1 / 6, 3 / 6, 5 / 6];
    const vs = [1 / 4, 3 / 4];
    expect(u).toEqual([...us, ...us]);
    expect(v).toEqual([vs[0], vs[0], vs[0], vs[1], vs[1], vs[1]]);
    const r = evaluateGrid(g, { formulas: { hue: "r" }, seed: 1 }).map((c) => c.values.hue);
    const th = evaluateGrid(g, { formulas: { hue: "theta" }, seed: 1 }).map((c) => c.values.hue);
    // cell (col 2, row 1): u = 5/6, v = 3/4
    expect(r[5]).toBeCloseTo(Math.hypot(5 / 6 - 0.5, 0.25));
    expect(th[5]).toBeCloseTo(Math.atan2(0.25, 5 / 6 - 0.5));
    // cell (col 1, row 0): u = 1/2, v = 1/4, straight above center
    expect(r[1]).toBeCloseTo(0.25);
    expect(th[1]).toBeCloseTo(-Math.PI / 2);
  });
});
```

**Step 2: Run to verify it fails**

Run: `pnpm --filter @gcc/core test pipeline`
Expected: FAIL, cannot resolve `./pipeline`.

**Step 3: Implement**

`packages/core/src/pipeline.ts`:
```ts
import { compileFormula, type CompiledFormula } from "./formula/compile";
import { createFunctions, FUNCTION_ARITY } from "./formula/functions";
import type { Cell, Grid } from "./grid/types";

/** Phase 1 has one property. Phase 2 replaces this with a registry. */
export const PROPERTY_DEFAULTS: Readonly<Record<string, number>> = Object.freeze({ hue: 0 });

const BUILTIN_VARIABLES = ["x", "y", "u", "v", "r", "theta", "t"];

const SLIDER_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const RESERVED_NAMES = new Set([
  ...BUILTIN_VARIABLES,
  ...Object.keys(FUNCTION_ARITY),
  "pi",
  "e",
  "__proto__",
  "constructor",
  "prototype",
]);

/**
 * A problem with the pipeline's own inputs (as opposed to a FormulaError,
 * which describes a problem inside one formula's text).
 * `propertyName` is the offending slider or property name, when there is one.
 * (It is not called `name` because that is Error.name, which is "PipelineError".)
 */
export class PipelineError extends Error {
  constructor(
    message: string,
    public kind: "slider" | "property" | "formulas",
    public propertyName?: string,
  ) {
    super(message);
    this.name = "PipelineError";
  }
}

/** Slider names are user input: they must be plain identifiers that cannot shadow built-ins. */
function checkSliders(sliders: Record<string, number>): void {
  for (const [name, value] of Object.entries(sliders)) {
    if (!SLIDER_NAME.test(name)) throw new PipelineError(`Invalid slider name '${name}'`, "slider", name);
    if (RESERVED_NAMES.has(name)) throw new PipelineError(`Slider name '${name}' is reserved`, "slider", name);
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new PipelineError(`Slider '${name}' must be a finite number`, "slider", name);
    }
  }
}

export interface PipelineOptions {
  /** Property name to formula text. Missing, null or blank means use the default. */
  formulas: Record<string, string>;
  /** Noise seed. Truncated to a 32-bit integer; NaN becomes 0. */
  seed: number;
  /** Slider name to value. Names must be plain identifiers; values must be finite numbers. */
  sliders?: Record<string, number>;
  /**
   * Called once per property after evaluation if any cell's result was NaN or
   * infinite and was replaced by the default. `count` is how many cells fell
   * back, `total` is the number of cells.
   */
  onNonFinite?: (property: string, count: number, total: number) => void;
}

export interface CellRecord {
  cell: Cell;
  values: Record<string, number>;
}

/**
 * Evaluate each property's formula for every cell of the grid.
 *
 * Inputs: the grid, a formula per property (blank or missing means the
 * property's default), a noise seed, and optional slider values that formulas
 * can read as variables.
 *
 * Output: one record per cell, row-major, in the same order as `grid.cells()`.
 * Each record holds the cell and a value for every known property. Results that
 * are NaN or infinite are replaced by the property's default (see `onNonFinite`).
 *
 * Errors: PipelineError for bad slider names or values, unknown properties and
 * malformed `formulas`; FormulaError (from the compiler) for a formula that
 * does not compile. All formulas are compiled before any cell is evaluated.
 *
 * Call once per render and reuse the result.
 */
export function evaluateGrid(grid: Grid, opts: PipelineOptions): CellRecord[] {
  const sliders = opts.sliders ?? {};
  checkSliders(sliders);
  const functions = createFunctions(opts.seed);
  const variables = [...BUILTIN_VARIABLES, ...Object.keys(sliders)];

  const formulas = opts.formulas ?? {};
  if (typeof formulas !== "object" || Array.isArray(formulas)) {
    throw new PipelineError("Formulas must be an object of property name to text", "formulas");
  }
  const compiled: Record<string, CompiledFormula> = {};
  for (const [prop, text] of Object.entries(formulas)) {
    if (!Object.hasOwn(PROPERTY_DEFAULTS, prop)) {
      throw new PipelineError(`Unknown property '${prop}'`, "property", prop);
    }
    if (text === undefined || text === null) continue;
    if (typeof text !== "string") throw new PipelineError(`Formula for '${prop}' must be text`, "formulas", prop);
    if (text.trim() === "") continue;
    compiled[prop] = compileFormula(text, { variables, functions });
  }

  const props = Object.entries(PROPERTY_DEFAULTS).map(
    ([prop, fallback]) => [prop, fallback, compiled[prop]] as [string, number, CompiledFormula | undefined],
  );
  const fallbackCounts = props.map(() => 0);

  // One scope object is reused for every cell: compiled formulas only read from it.
  // u, v: cell center divided by the grid extent, so 0 to 1 across the grid.
  // r: distance from the center (0.5, 0.5) in u/v units: 0 at the center, about
  //    0.707 at the corners; distorted by the aspect ratio on non-square grids.
  // theta: atan2(v - 0.5, u - 0.5). v points down, so it runs clockwise on
  //    screen; range (-PI, PI], 0 points right.
  // t: fixed at 0 in Phase 1.
  const scope: Record<string, number> = { ...sliders, t: 0, x: 0, y: 0, u: 0, v: 0, r: 0, theta: 0 };

  const cells = grid.cells();
  const records: CellRecord[] = new Array(cells.length);
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    const u = cell.cx / grid.width;
    const v = cell.cy / grid.height;
    scope.x = cell.col;
    scope.y = cell.row;
    scope.u = u;
    scope.v = v;
    scope.r = Math.hypot(u - 0.5, v - 0.5);
    scope.theta = Math.atan2(v - 0.5, u - 0.5);
    const values: Record<string, number> = {};
    for (let p = 0; p < props.length; p++) {
      const [prop, fallback, fn] = props[p];
      const result = fn ? fn(scope) : fallback;
      if (Number.isFinite(result)) {
        values[prop] = result;
      } else {
        values[prop] = fallback;
        fallbackCounts[p]++;
      }
    }
    records[i] = { cell, values };
  }

  if (opts.onNonFinite) {
    props.forEach(([prop], p) => {
      if (fallbackCounts[p] > 0) opts.onNonFinite!(prop, fallbackCounts[p], cells.length);
    });
  }
  return records;
}
```

**Step 4: Run to verify it passes**

Run: `pnpm --filter @gcc/core test pipeline`
Expected: 26 tests pass.

**Step 5: Commit**

```bash
git add packages/core/src/pipeline.ts packages/core/src/pipeline.test.ts
git commit -m "feat(core): evaluate formulas per grid cell"
```

---

### Task 7: Canvas 2D renderer

**Files:**
- Create: `packages/core/src/render/canvas.ts`
- Test: `packages/core/src/render/canvas.test.ts`

**Step 1: Write the failing test**

`packages/core/src/render/canvas.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { renderCanvas, type Ctx2D } from "./canvas";
import { createSquareGrid } from "../grid/square";
import { evaluateGrid, type CellRecord } from "../pipeline";
import type { Grid } from "../grid/types";

class FakeCtx implements Ctx2D {
  fillStyle: string = "";
  calls: { style: string; rect: [number, number, number, number] }[] = [];
  fillRect(x: number, y: number, w: number, h: number) {
    this.calls.push({ style: this.fillStyle, rect: [x, y, w, h] });
  }
}

describe("renderCanvas", () => {
  it("fills one rect per cell, scaled to the pixel size", () => {
    const grid = createSquareGrid(2, 1);
    const records = evaluateGrid(grid, { formulas: { hue: "x * 120" }, seed: 1 });
    const ctx = new FakeCtx();
    renderCanvas(ctx, grid, records, 100, 50);
    expect(ctx.calls).toEqual([
      { style: "hsl(0 70% 50%)", rect: [0, 0, 50, 50] },
      { style: "hsl(120 70% 50%)", rect: [50, 0, 50, 50] },
    ]);
  });

  it("leaves no seams when cells do not divide the pixel size evenly", () => {
    const grid = createSquareGrid(3, 1);
    const records = evaluateGrid(grid, { formulas: {}, seed: 1 });
    const ctx = new FakeCtx();
    renderCanvas(ctx, grid, records, 100, 10);
    const edges = ctx.calls.map((c) => [c.rect[0], c.rect[0] + c.rect[2]]);
    expect(edges[0][0]).toBe(0);
    expect(edges[2][1]).toBe(100);
    expect(edges[1][0]).toBeLessThanOrEqual(edges[0][1]);
    expect(edges[2][0]).toBeLessThanOrEqual(edges[1][1]);
  });

  it("floors the near edge and ceils the far edge", () => {
    // Cell 1 spans 33.33..66.67 px, so it must be drawn as 33..67.
    const grid = createSquareGrid(3, 1);
    const records = evaluateGrid(grid, { formulas: {}, seed: 1 });
    const ctx = new FakeCtx();
    renderCanvas(ctx, grid, records, 100, 10);
    expect(ctx.calls[1].rect).toEqual([33, 0, 34, 10]);
  });

  it("scales x and y independently on a non-square grid", () => {
    const grid = createSquareGrid(3, 2);
    const records = evaluateGrid(grid, { formulas: {}, seed: 1 });
    const ctx = new FakeCtx();
    renderCanvas(ctx, grid, records, 300, 100);
    expect(ctx.calls).toHaveLength(6);
    expect(ctx.calls[0].rect).toEqual([0, 0, 100, 50]);
    expect(ctx.calls[1].rect).toEqual([100, 0, 100, 50]);
    expect(ctx.calls[2].rect).toEqual([200, 0, 100, 50]);
    expect(ctx.calls[3].rect).toEqual([0, 50, 100, 50]);
    expect(ctx.calls[4].rect).toEqual([100, 50, 100, 50]);
    expect(ctx.calls[5].rect).toEqual([200, 50, 100, 50]);
  });

  it("makes no calls and does not throw for empty records", () => {
    const grid = createSquareGrid(2, 2);
    const ctx = new FakeCtx();
    expect(() => renderCanvas(ctx, grid, [], 100, 100)).not.toThrow();
    expect(ctx.calls).toEqual([]);
  });

  it("passes fractional and out-of-range hues through unchanged", () => {
    const grid = createSquareGrid(3, 1);
    const cells = grid.cells();
    const hues = [12.5, -30, 720];
    const records: CellRecord[] = cells.map((cell, i) => ({ cell, values: { hue: hues[i] } }));
    const ctx = new FakeCtx();
    renderCanvas(ctx, grid, records, 30, 10);
    expect(ctx.calls.map((c) => c.style)).toEqual([
      "hsl(12.5 70% 50%)",
      "hsl(-30 70% 50%)",
      "hsl(720 70% 50%)",
    ]);
  });

  it("draws each cell from its own center and size, not assuming a tiling", () => {
    const grid: Grid = {
      cols: 2,
      rows: 1,
      width: 10,
      height: 10,
      cells: () => [],
    };
    const records: CellRecord[] = [
      { cell: { col: 0, row: 0, cx: 5, cy: 5, width: 10, height: 10 }, values: { hue: 10 } },
      { cell: { col: 1, row: 0, cx: 7.5, cy: 2.5, width: 5, height: 5 }, values: { hue: 20 } },
    ];
    const ctx = new FakeCtx();
    renderCanvas(ctx, grid, records, 100, 200);
    expect(ctx.calls).toEqual([
      { style: "hsl(10 70% 50%)", rect: [0, 0, 100, 200] },
      { style: "hsl(20 70% 50%)", rect: [50, 0, 50, 100] },
    ]);
  });

  it.each([0, -1, NaN, Infinity, -Infinity])("throws RangeError for pixelWidth %s", (bad) => {
    const grid = createSquareGrid(1, 1);
    const ctx = new FakeCtx();
    expect(() => renderCanvas(ctx, grid, [], bad, 10)).toThrow(RangeError);
    expect(() => renderCanvas(ctx, grid, [], bad, 10)).toThrow(/pixelWidth/);
  });

  it.each([0, -1, NaN, Infinity, -Infinity])("throws RangeError for pixelHeight %s", (bad) => {
    const grid = createSquareGrid(1, 1);
    const ctx = new FakeCtx();
    expect(() => renderCanvas(ctx, grid, [], 10, bad)).toThrow(RangeError);
    expect(() => renderCanvas(ctx, grid, [], 10, bad)).toThrow(/pixelHeight/);
  });
});
```

**Step 2: Run to verify it fails**

Run: `pnpm --filter @gcc/core test canvas`
Expected: FAIL, cannot resolve `./canvas`.

**Step 3: Implement**

`packages/core/src/render/canvas.ts`:
```ts
import type { Grid } from "../grid/types";
import type { CellRecord } from "../pipeline";

/**
 * The slice of the Canvas 2D API the renderer uses. A browser
 * CanvasRenderingContext2D and a Node canvas context both satisfy it, which
 * keeps core free of DOM types.
 *
 * `fillStyle` is write-only as far as the renderer is concerned: it assigns a
 * CSS color string and never reads it back. The getter is typed `unknown` so
 * that real contexts, whose fillStyle also admits CanvasGradient and
 * CanvasPattern, are assignable without core naming those DOM types.
 */
export interface Ctx2D {
  get fillStyle(): unknown;
  set fillStyle(value: string);
  fillRect(x: number, y: number, w: number, h: number): void;
}

function checkSize(name: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive finite number, got ${value}`);
  }
}

export function renderCanvas(
  ctx: Ctx2D,
  grid: Grid,
  records: CellRecord[],
  pixelWidth: number,
  pixelHeight: number
): void {
  checkSize("pixelWidth", pixelWidth);
  checkSize("pixelHeight", pixelHeight);
  const sx = pixelWidth / grid.width;
  const sy = pixelHeight / grid.height;
  for (const { cell, values } of records) {
    // Floor the near edge and ceil the far edge so neighbors overlap by at
    // most a pixel instead of leaving seams.
    const x0 = Math.floor((cell.cx - cell.width / 2) * sx);
    const x1 = Math.ceil((cell.cx + cell.width / 2) * sx);
    const y0 = Math.floor((cell.cy - cell.height / 2) * sy);
    const y1 = Math.ceil((cell.cy + cell.height / 2) * sy);
    // The hue goes into the CSS string unchanged: hsl() accepts fractional,
    // negative and over-360 hues and wraps them itself.
    ctx.fillStyle = `hsl(${values.hue} 70% 50%)`;
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  }
}
```

`Ctx2D` declares `fillStyle` as a getter typed `unknown` plus a setter typed `string`. A plain `fillStyle: string` would not accept a real `CanvasRenderingContext2D` (its property type is `string | CanvasGradient | CanvasPattern`), and naming those types would need a `declare global` block that merges with the DOM types. The accessor form accepts a browser context, a Node canvas context and the test's `FakeCtx` with no global declarations.

**Step 4: Run to verify it passes**

Run: `pnpm --filter @gcc/core test canvas`
Expected: 17 tests pass (the 2 plan tests, 5 behavior tests, and 5 bad-pixelWidth plus 5 bad-pixelHeight cases).

Then run: `pnpm --filter @gcc/core typecheck`
Expected: no errors.

**Step 5: Commit**

```bash
git add packages/core/src/render
git commit -m "feat(core): add Canvas 2D renderer"
```

---

### Task 8: Public API and error contract

**Files:**
- Modify: `packages/core/src/index.ts`
- Test: `packages/core/src/index.test.ts`

**Step 1: Write the failing test**

`packages/core/src/index.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import * as core from "./index";
import type { Grid, CellRecord, Ctx2D, PipelineOptions } from "./index";

describe("core public API", () => {
  it("exports the Phase 1 surface", () => {
    expect(typeof core.compileFormula).toBe("function");
    expect(typeof core.createFunctions).toBe("function");
    expect(typeof core.createSquareGrid).toBe("function");
    expect(typeof core.evaluateGrid).toBe("function");
    expect(typeof core.renderCanvas).toBe("function");
    expect(typeof core.FormulaError).toBe("function");
  });

  it("exports the remaining runtime values", () => {
    expect(typeof core.FUNCTION_ARITY).toBe("object");
    expect(core.MAX_CELLS).toBe(2_000_000);
    expect(typeof core.PipelineError).toBe("function");
    expect(Object.isFrozen(core.PROPERTY_DEFAULTS)).toBe(true);
    expect(typeof core.createNoise).toBe("function");
  });

  it("exports exactly the intended runtime set", () => {
    expect(Object.keys(core).sort()).toEqual([
      "FUNCTION_ARITY",
      "FormulaError",
      "MAX_CELLS",
      "PROPERTY_DEFAULTS",
      "PipelineError",
      "compileFormula",
      "createFunctions",
      "createNoise",
      "createSquareGrid",
      "evaluateGrid",
      "renderCanvas",
    ]);
  });

  it("exports usable types (checked by typecheck)", () => {
    const grid: Grid = core.createSquareGrid(1, 1);
    const opts: PipelineOptions = { formulas: {}, seed: 1 };
    const records: CellRecord[] = core.evaluateGrid(grid, opts);
    const ctx: Ctx2D = {
      get fillStyle() {
        return "";
      },
      set fillStyle(_v: string) {},
      fillRect() {},
    };
    core.renderCanvas(ctx, grid, records, 10, 10);
    expect(records).toHaveLength(1);
  });

  it("renders a 2x2 grid end to end through the public API", () => {
    const grid = core.createSquareGrid(2, 2);
    const records = core.evaluateGrid(grid, { formulas: { hue: "x * 90 + y * 10" }, seed: 1 });
    const calls: { style: unknown; rect: number[] }[] = [];
    let style = "";
    const ctx: Ctx2D = {
      get fillStyle() {
        return style;
      },
      set fillStyle(v: string) {
        style = v;
      },
      fillRect(x, y, w, h) {
        calls.push({ style, rect: [x, y, w, h] });
      },
    };
    core.renderCanvas(ctx, grid, records, 100, 100);
    expect(calls).toEqual([
      { style: "hsl(0 70% 50%)", rect: [0, 0, 50, 50] },
      { style: "hsl(90 70% 50%)", rect: [50, 0, 50, 50] },
      { style: "hsl(10 70% 50%)", rect: [0, 50, 50, 50] },
      { style: "hsl(100 70% 50%)", rect: [50, 50, 50, 50] },
    ]);
  });
});
```

**Step 2: Run to verify it fails**

Run: `pnpm --filter @gcc/core test index`
Expected: FAIL, exports are undefined.

**Step 3: Implement**

`packages/core/src/index.ts`:
```ts
export { compileFormula, FormulaError } from "./formula/compile";
export type { CompiledFormula, CompileOptions, Scope } from "./formula/compile";
export { createFunctions, FUNCTION_ARITY } from "./formula/functions";
export type { FormulaFunctions } from "./formula/functions";
export { createNoise } from "./formula/noise";
export { createSquareGrid, MAX_CELLS } from "./grid/square";
export type { Cell, Grid } from "./grid/types";
export { evaluateGrid, PipelineError, PROPERTY_DEFAULTS } from "./pipeline";
export type { CellRecord, PipelineOptions } from "./pipeline";
export { renderCanvas } from "./render/canvas";
export type { Ctx2D } from "./render/canvas";
```

**Step 4: Run the full core suite and typecheck**

Run: `pnpm --filter @gcc/core test && pnpm --filter @gcc/core typecheck`
Expected: all tests pass, no type errors.

**Step 5: Commit**

```bash
git add packages/core/src/index.ts packages/core/src/index.test.ts
git commit -m "feat(core): export public API"
```

---

### Task 9: Web app: one formula, one image

**Files:**
- Create: `packages/web/package.json`, `packages/web/tsconfig.json`, `packages/web/vite.config.ts`, `packages/web/index.html`
- Create: `packages/web/src/main.tsx`, `packages/web/src/App.tsx`
- Test: manual verification (a React test suite is deferred to Phase 3)

**Step 1: Create the package**

`packages/web/package.json`:
```json
{
  "name": "@gcc/web",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "typecheck": "tsc --noEmit -p ."
  },
  "dependencies": {
    "@gcc/core": "workspace:*",
    "react": "^19.3.1",
    "react-dom": "^19.3.1"
  },
  "devDependencies": {
    "@types/react": "^19.3.3",
    "@types/react-dom": "^19.3.0",
    "@vitejs/plugin-react": "^6.3.1",
    "typescript": "^7.0.2",
    "vite": "^8.4.1"
  }
}
```

`packages/web/tsconfig.json`:
```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "lib": ["ES2022", "DOM", "DOM.Iterable"], "jsx": "react-jsx" },
  "include": ["src", "vite.config.ts"]
}
```

`packages/web/vite.config.ts`:
```ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({ plugins: [react()] });
```

`packages/web/index.html`:
```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Generative Cell Canvas</title>
  </head>
  <body style="margin:0;font-family:system-ui,sans-serif;background:#111;color:#eee">
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

**Step 2: Install dependencies**

Run:
```bash
pnpm --filter @gcc/web add react react-dom
pnpm --filter @gcc/web add -D vite @vitejs/plugin-react typescript @types/react @types/react-dom
```
(`@gcc/core` is already a workspace dependency in `package.json`.) Expected: installs succeed. No pnpm 12 build-script approval or config change was needed.

**Step 3: Create the entry and app**

`packages/web/src/main.tsx`:
```tsx
import { createRoot } from "react-dom/client";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(<App />);
```

`packages/web/src/App.tsx`:
```tsx
import { useEffect, useRef, useState } from "react";
import { createSquareGrid, evaluateGrid, renderCanvas, FormulaError } from "@gcc/core";

const SIZE = 600;
const COLS = 100;
const ROWS = 100;

export function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [formula, setFormula] = useState("(x + y) * 3 + noise(u * 5, v * 5) * 120");
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    try {
      const grid = createSquareGrid(COLS, ROWS);
      const warnings: string[] = [];
      const records = evaluateGrid(grid, {
        formulas: { hue: formula },
        seed: 1,
        onNonFinite: (property, count, total) =>
          warnings.push(`${count} of ${total} cells gave a non-finite result for '${property}'; the default is used there`),
      });
      renderCanvas(ctx, grid, records, SIZE, SIZE);
      setError(null);
      setWarning(warnings.length > 0 ? warnings.join("; ") : null);
    } catch (err) {
      // Keep the last good frame on screen; show the message. Pipeline errors
      // (for example a bad slider name) are plain Errors, so show those too
      // instead of crashing the page. A zero-width range (start == end) means
      // "at this position", for example the end of an unfinished formula.
      if (err instanceof FormulaError) {
        const where = err.start === err.end ? `at char ${err.start}` : `chars ${err.start}-${err.end}`;
        setError(`${err.message} (${where})`);
      } else {
        setError(err instanceof Error ? err.message : String(err));
      }
    }
  }, [formula]);

  return (
    <div style={{ display: "flex", gap: 16, padding: 16 }}>
      <canvas ref={canvasRef} width={SIZE} height={SIZE} />
      <div style={{ flex: 1, maxWidth: 480 }}>
        <label htmlFor="hue">hue formula</label>
        <textarea
          id="hue"
          value={formula}
          onChange={(e) => setFormula(e.target.value)}
          rows={4}
          style={{ width: "100%", fontFamily: "monospace", marginTop: 4 }}
        />
        {error && <p role="alert" style={{ color: "#f66" }}>{error}</p>}
        {warning && <p role="status" style={{ color: "#fc6" }}>{warning}</p>}
        <p style={{ opacity: 0.6, fontSize: 13 }}>
          Variables: x y u v r theta t. Functions: sin cos tan abs floor ceil sqrt pow min max mod mix clamp smoothstep noise.
        </p>
      </div>
    </div>
  );
}
```

**Step 4: Typecheck**

Run: `pnpm --filter @gcc/web typecheck`
Expected: no errors.

**Note:** the grid is capped at 100x100 on purpose (the pipeline takes about 1 ms per 10,000 cells, but 1M cells would block the page for seconds). The page passes `onNonFinite` to `evaluateGrid` and shows a yellow warning when cells fall back to the default.

**Step 5: Build**

Run: `pnpm --filter @gcc/web build`
Expected: success. Resolved: vite 8.4.1, react 19.3.1, @vitejs/plugin-react 6.3.1, typescript 7.0.2, @types/react 19.3.3. Bundle: about 878 kB JS, 254 kB gzip (mathjs is bundled; Vite warns about the 500 kB chunk limit, which is fine for now).

**Step 6: Run and verify visually**

Run: `pnpm dev`
Open the printed local URL. Expected:
- A 600x600 colored grid appears with diagonal bands and noise.
- Change the formula to `u * 360`: smooth left-to-right hue sweep.
- Change it to `r * 720`: concentric rings from the center.
- Type `nope`: error "Unknown variable 'nope' (chars 0-4)" and the previous image stays.
- Type `1 +`: "Unexpected end of expression (at char 3)" and the previous image stays.
- Type `sqrt(0 - 1)`: a yellow "non-finite" warning and a uniform default-hue image.
- Browser console: no errors (a favicon 404 is harmless).

**Step 7: Commit**

```bash
git add packages/web pnpm-lock.yaml docs
git commit -m "feat(web): minimal formula-to-image page"
```

---

### Task 10: Phase 1 wrap-up

**Step 1: Run everything**

Run: `pnpm test && pnpm typecheck`
Expected: all core tests pass, both packages typecheck.

**Step 2: Check that core stays headless**

Run: `grep -rnE "document|window|localStorage|from \"react" packages/core/src || echo clean`
Expected: `clean`.

**Step 3: Record decisions in the design doc**

Add to the "Open items" section of `docs/plans/2026-12-02-generative-cell-canvas-design.md` anything Phase 1 uncovered (for example whether the `declare global` workaround in the renderer was needed, and the measured frame time for a 100x100 grid).

**Step 4: Commit**

```bash
git add -A
git commit -m "docs: record Phase 1 findings"
```

---

## Later phases (to be detailed when reached)

Each gets its own plan file written after the previous phase lands, so it builds on the real APIs.

**Phase 2: Full cell model.** Property and shape registries replace `PROPERTY_DEFAULTS`. Shapes: circle, regular polygon, line, ring. Properties: fill hue, fill sat/light, stroke color, stroke thickness, size, rotation, opacity, visibility. Hex grid (pointy and flat) behind the existing `Grid` interface, plus `q`, `s` variables. Renderer draws shapes, not rects. First `layers` array in the pipeline.

**Phase 3: Web UI.** Tailwind, resizable split pane, CodeMirror 6 editor with error markers and autocomplete, registry-built property fields, slider panel, viewport controls (grid type, orientation, size, seed).

**Phase 4: Presets and export.** Versioned zod preset schema and migration, localStorage manager, JSON import/export, shipped test presets (gradient, polar rose, noise field, hex honeycomb) with cell-record snapshot tests, PNG export at any pixel size, SVG writer with cell cap.

**Phase 5: CLI/MCP.** `cli` package with `@napi-rs/canvas`: render, validate, list commands, then an MCP server over the same functions.

**Later:** animation with `t`, WebGL/GLSL backend, multi-layer UI, audio and cursor variables, double-buffered state, video capture, live chat-to-browser link.
