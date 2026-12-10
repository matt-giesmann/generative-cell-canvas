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

  it("enforces argument count ranges for optional-seed field functions", () => {
    expect(() => run("rand(1)")).toThrow(/'rand' takes 2 to 3 arguments, got 1/);
    expect(() => run("rand(1, 2, 3, 4)")).toThrow(/'rand' takes 2 to 3 arguments, got 4/);
    expect(() => run("fbm(1, 2)")).toThrow(/'fbm' takes 3 to 4 arguments, got 2/);
    expect(run("rand(1, 2)")).toBeGreaterThanOrEqual(0);
    expect(run("rand(1, 2, 9)")).toBeGreaterThanOrEqual(0);
    expect(run("fbm(1.3, 2.2, 4)")).toBeGreaterThanOrEqual(0);
    expect(run("worley(1.3, 2.2, 5)")).toBeLessThanOrEqual(1);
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

describe("compileFormula variables", () => {
  const vars = (src: string, variables = options.variables) => [...compileFormula(src, { ...options, variables }).variables].sort();

  it("lists the variables a formula reads, once each", () => {
    expect(vars("x * x + sin(y) + 1")).toEqual(["x", "y"]);
  });

  it("is empty for a formula without variables", () => {
    expect(vars("1 + 2")).toEqual([]);
  });

  it("leaves out constants and function names", () => {
    expect(vars("pi * e + noise(u, v)")).toEqual(["u", "v"]);
  });

  it("includes extra variable names such as equations", () => {
    expect(vars("0.5 * n + k", [...options.variables, "n", "k", "unused"])).toEqual(["k", "n"]);
  });

  it("still calls like a function", () => {
    expect(compileFormula("x + 1", options)(scope)).toBe(4);
  });
});
