export { compileFormula, FormulaError } from "./formula/compile";
export { renameVariable, findIdentifiers } from "./formula/rename";
export type { IdentifierToken } from "./formula/rename";
export type { CompiledFormula, CompileOptions, Scope } from "./formula/compile";
export { createFunctions, FUNCTION_ARITY } from "./formula/functions";
export type { FormulaFunctions } from "./formula/functions";
export { createNoise } from "./formula/noise";
export { createSquareGrid, MAX_CELLS } from "./grid/square";
export { MAX_SIDE } from "./grid/dims";
export { createHexGrid } from "./grid/hex";
export type { HexOrientation } from "./grid/hex";
export type { Cell, Grid, GridKind } from "./grid/types";
export { evaluateGrid, PipelineError, PROPERTY_DEFAULTS, checkEquationName, checkGuideName } from "./pipeline";
export type { CellRecord, PipelineOptions, EquationSpec, EquationCache, GuideSpec } from "./pipeline";
export type { Ctx2D } from "./render/canvas";
export { evaluateScene, DEFAULT_BACKGROUND } from "./scene";
export type { Background, LayerSpec, SceneSpec, PolygonSpec, PolygonInput, FillRule, SceneOptions, EvaluatedLayer, EvaluatedScene } from "./scene";
export { renderScene } from "./render/scene";
export type { ShapeCtx2D, RenderSceneOptions } from "./render/scene";
export { renderSceneToSvg } from "./render/svg";
export type { SvgOptions } from "./render/svg";
export { resolveGeometry, polygonVertices } from "./render/geometry";
export type { Geometry } from "./render/geometry";
export { hsla } from "./render/color";
export { listProperties, getProperty } from "./registry/properties";
export type { PropertyDef } from "./registry/properties";
export { listShapes, getShape } from "./registry/shapes";
export type { ShapeDef } from "./registry/shapes";
export {
  BUILTIN_VARIABLES, HEX_VARIABLES, CONSTANT_VALUES, VARIABLE_DOCS, CONSTANT_DOCS, FUNCTION_DOCS,
} from "./formula/names";
export { PRESET_VERSION, PRESET_LIMITS, parsePreset, serializePreset } from "./preset/schema";
export type { Preset, PresetGridKind, PresetLayer, PresetSlider, PresetEquation, PresetPolygon, PresetGuide, ParsePresetResult } from "./preset/schema";
export { SHIPPED_PRESETS } from "./presets/shipped";
export {
  EXPORT_WIDTH_PRESETS, MIN_EXPORT_WIDTH, MAX_EXPORT_WIDTH, MAX_EXPORT_SIDE, MAX_EXPORT_AREA, SAFE_EXPORT_AREA,
  exportSize, parseExportWidth, describeExportRisk,
} from "./export/size";
export { SVG_COMFORT_CELLS, SVG_WARN_BYTES, SVG_MAX_BYTES, estimateSvgBytes, describeSvgRisk } from "./export/svgRisk";
export type { ExportSize, ExportRisk, RiskLevel, ParsedExportWidth } from "./export/size";
export { parsePath, flattenPath, pathToPoints, PATH_LIMITS } from "./path";
export type { PathCommand, PathResult } from "./path";
export { parseGuidePath, computeGuideField, GUIDE_LIMITS } from "./guides";
export type { FlatGuide, GuideField, GuideSegment, GuideSubpath } from "./guides";
export { guideVariableNames, guideVariableDocs } from "./formula/names";
