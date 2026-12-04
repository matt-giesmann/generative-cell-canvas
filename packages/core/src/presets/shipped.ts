import type { Preset, PresetLayer } from "../preset/schema";

const honeycombLayers = (rotation: string): PresetLayer[] => [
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

/** Presets that ship with the app. The first is what a new session starts with. */
export const SHIPPED_PRESETS: readonly Preset[] = [
  {
    version: 1,
    name: "Hexagon rings (square grid)",
    grid: { kind: "square", cols: 20, rows: 20 },
    seed: 1,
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
    sliders: [],
  },
  {
    version: 1,
    name: "Honeycomb (flat-top hex grid)",
    grid: { kind: "hex-flat", cols: 16, rows: 14 },
    seed: 1,
    background: { hue: 230, saturation: 0.25, lightness: 0.07 },
    layers: honeycombLayers("0"),
    sliders: [],
  },
  {
    version: 1,
    name: "Honeycomb (pointy-top hex grid)",
    grid: { kind: "hex-pointy", cols: 16, rows: 14 },
    seed: 1,
    background: { hue: 230, saturation: 0.25, lightness: 0.07 },
    layers: honeycombLayers("pi / 6"),
    sliders: [],
  },
  {
    version: 1,
    name: "Noise field (with sliders)",
    grid: { kind: "square", cols: 24, rows: 24 },
    seed: 1,
    background: { hue: 230, saturation: 0.2, lightness: 0.06 },
    layers: [
      {
        shape: "circle",
        formulas: {
          size: "0.35 + 0.55 * noise(u * scale, v * scale)",
          fillHue: "noise(u * scale + 10, v * scale + 10) * 120 + shift",
          fillSat: "0.7",
          fillLight: "0.35 + 0.3 * noise(u * scale + 20, v * scale + 20)",
        },
      },
    ],
    sliders: [
      { name: "scale", value: 4, min: 1, max: 12, step: 0.5 },
      { name: "shift", value: 200, min: 0, max: 360, step: 1 },
    ],
  },
];
