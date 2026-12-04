/** Clamp to 0-1; a non-finite value (NaN, +-Infinity) counts as 0 so a colour is never "NaN". */
const clamp01 = (x: number) => (Number.isFinite(x) ? Math.min(Math.max(x, 0), 1) : 0);
const pct = (x: number) => Number((clamp01(x) * 100).toFixed(3));

/** The numbers `hsla` prints: hue as given, saturation and lightness as percentages (0-100), alpha 0-1. */
export interface HslaParts {
  hue: number;
  saturation: number;
  lightness: number;
  alpha: number;
}

/** Clamp and round hue, saturation, lightness (0-1) and alpha (0-1) exactly as `hsla` prints them. */
export function hslaParts(hue: number, saturation: number, lightness: number, alpha: number): HslaParts {
  return { hue, saturation: pct(saturation), lightness: pct(lightness), alpha: Number(clamp01(alpha).toFixed(4)) };
}

/**
 * CSS color string from hue (degrees, any value: CSS wraps it), saturation,
 * lightness and alpha (each 0-1, clamped). Shared by every renderer so the
 * SVG writer produces the same colors as the canvas.
 */
export function hsla(hue: number, saturation: number, lightness: number, alpha: number): string {
  const p = hslaParts(hue, saturation, lightness, alpha);
  return `hsl(${p.hue} ${p.saturation}% ${p.lightness}% / ${p.alpha})`;
}

/**
 * Opaque `#rrggbb` for the colour `hsla` would print (the CSS hsl-to-sRGB algorithm; the hue wraps and a
 * non-finite hue counts as 0). Used by the SVG writer, whose colour attributes must work in every viewer.
 */
export function hslPartsToHex(p: Pick<HslaParts, "hue" | "saturation" | "lightness">): string {
  const hue = Number.isFinite(p.hue) ? ((p.hue % 360) + 360) % 360 : 0;
  const s = Number.isFinite(p.saturation) ? p.saturation / 100 : 0;
  const l = Number.isFinite(p.lightness) ? p.lightness / 100 : 0;
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12;
    const v = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(Math.min(Math.max(v, 0), 1) * 255).toString(16).padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}
