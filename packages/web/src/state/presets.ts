import type { SceneLoad } from "./editorState";

export interface Preset extends SceneLoad {
  label: string;
}

const honeycombLayers = (rotation: string): SceneLoad["layers"] => [
  {
    shape: "polygon",
    formulas: {
      sides: "6",
      size: "0.94",
      rotation,
      fillHue: "q * 30 + s * 12",
      fillSat: "0.6",
      fillLight: "0.3 + 0.2 * noise(u * 5, v * 5)",
      strokeWidth: "0.06",
      strokeHue: "q * 30 + s * 12 + 180",
      strokeLight: "0.65",
    },
  },
  {
    shape: "circle",
    formulas: {
      size: "0.25 + 0.2 * sin(x * 0.8 + y * 0.5)",
      fillHue: "q * 30 + s * 12 + 180",
      fillLight: "0.6",
    },
  },
];

// `import type` above is erased at build time, so editorState.ts and presets.ts do not form a runtime cycle.
export const PRESETS: Preset[] = [
  {
    label: "Hexagon rings (square grid)",
    gridKind: "square",
    cols: 20,
    rows: 20,
    background: { hue: 220, saturation: 0.3, lightness: 0.08 },
    layers: [
      {
        shape: "polygon",
        formulas: {
          sides: "6",
          size: "0.5 + 0.4 * noise(u * 4, v * 4)",
          strokeWidth: "0.04 + 0.12 * v",
          strokeHue: "u * 300",
          strokeSat: "0.8",
          strokeLight: "0.55",
          fillHue: "u * 300 + 150",
          fillSat: "0.6",
          fillLight: "0.25 + 0.3 * noise(u * 6, v * 6)",
        },
      },
      {
        shape: "polygon",
        formulas: {
          size: "0.2 + 0.15 * sin(x * 0.7)",
          rotation: "pi / 6",
          fillAlpha: "0",
          strokeWidth: "0.03 + 0.04 * u",
          strokeHue: "(1 - u) * 300",
        },
      },
    ],
  },
  {
    label: "Honeycomb (flat-top hex grid)",
    gridKind: "hex-flat",
    cols: 16,
    rows: 14,
    background: { hue: 230, saturation: 0.25, lightness: 0.07 },
    layers: honeycombLayers("0"),
  },
  {
    label: "Honeycomb (pointy-top hex grid)",
    gridKind: "hex-pointy",
    cols: 16,
    rows: 14,
    background: { hue: 230, saturation: 0.25, lightness: 0.07 },
    layers: honeycombLayers("pi / 6"),
  },
];
