const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
const pct = (x: number) => Number((clamp01(x) * 100).toFixed(3));

/**
 * CSS color string from hue (degrees, any value: CSS wraps it), saturation,
 * lightness and alpha (each 0-1, clamped). Shared by every renderer so the
 * SVG writer will produce the same colors as the canvas.
 */
export function hsla(hue: number, saturation: number, lightness: number, alpha: number): string {
  return `hsl(${hue} ${pct(saturation)}% ${pct(lightness)}% / ${Number(clamp01(alpha).toFixed(4))})`;
}
