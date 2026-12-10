import {
  BUILTIN_VARIABLES, CONSTANT_DOCS, CONSTANT_VALUES, FUNCTION_ARITY, FUNCTION_DOCS, HEX_VARIABLES, listProperties,
  listShapes, VARIABLE_DOCS,
} from "@gcc/core";

export interface FunctionInfo { name: string; signature: string; description: string; arity: number | [number, number] }
export interface VariableInfo { name: string; description: string; hexOnly: boolean }
export interface ConstantInfo { name: string; value: number; description: string }
export interface PropertyInfo { name: string; default: number; min?: number; max?: number; unit: string; description: string }
export interface ShapeInfo {
  name: string;
  description: string;
  usesSides: boolean;
  /** The shape-specific properties it uses (the common ones apply to every shape). */
  properties: string[];
}

export interface FormulaReference {
  functions: FunctionInfo[];
  variables: VariableInfo[];
  constants: ConstantInfo[];
  properties: PropertyInfo[];
  shapes: ShapeInfo[];
}

export function describeFunctions(): FunctionInfo[] {
  return Object.entries(FUNCTION_DOCS).map(([name, doc]) => {
    const arity = FUNCTION_ARITY[name];
    return {
      name,
      signature: doc.signature,
      description: doc.description,
      arity: typeof arity === "number" ? arity : ([arity[0], arity[1]] as [number, number]),
    };
  });
}

export function describeVariables(): VariableInfo[] {
  return [
    ...BUILTIN_VARIABLES.map((name) => ({ name, description: VARIABLE_DOCS[name] ?? "", hexOnly: false })),
    ...HEX_VARIABLES.map((name) => ({ name, description: VARIABLE_DOCS[name] ?? "", hexOnly: true })),
  ];
}

export function describeConstants(): ConstantInfo[] {
  return Object.keys(CONSTANT_VALUES).map((name) => ({ name, value: CONSTANT_VALUES[name], description: CONSTANT_DOCS[name] ?? "" }));
}

export function describeProperties(): PropertyInfo[] {
  return listProperties().map((p) => ({
    name: p.name,
    default: p.default,
    ...(p.min !== undefined ? { min: p.min } : {}),
    ...(p.max !== undefined ? { max: p.max } : {}),
    unit: p.unit,
    description: p.description,
  }));
}

export function describeShapes(): ShapeInfo[] {
  return listShapes().map((s) => ({ name: s.name, description: s.description, usesSides: s.usesSides, properties: [...s.properties] }));
}

/** Everything a formula author (or a chat agent) can use, as plain data. */
export function formulaReference(): FormulaReference {
  return {
    functions: describeFunctions(),
    variables: describeVariables(),
    constants: describeConstants(),
    properties: describeProperties(),
    shapes: describeShapes(),
  };
}
