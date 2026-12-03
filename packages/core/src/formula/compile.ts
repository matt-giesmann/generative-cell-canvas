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
  /** Set by the pipeline: the property whose formula failed. */
  property?: string;
  layerIndex?: number;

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
 *
 * `opts.variables` must be pre-validated identifiers that do not collide with
 * prototype names ("__proto__", "constructor"). The pipeline validates slider
 * names, but compileFormula itself trusts them.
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
