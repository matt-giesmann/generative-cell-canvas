import { PREVIEW_MODES, type PreviewMode as Mode } from "../previewMode";

const LABELS: Record<Mode, string> = { fit: "Fit", sharp: "Sharp", fixed: "Fixed" };
const HINTS: Record<Mode, string> = {
  fit: "Stretch the picture to the pane",
  sharp: "Redraw at the pane's size (crisper, slower)",
  fixed: "600 px wide",
};

export function PreviewMode({ value, onChange }: { value: Mode; onChange: (mode: Mode) => void }) {
  return (
    <div role="radiogroup" aria-label="Preview" className="flex items-center gap-3 text-sm">
      <span className="text-neutral-400" aria-hidden="true">Preview</span>
      {PREVIEW_MODES.map((mode) => (
        <label key={mode} title={HINTS[mode]} className="flex items-center gap-1">
          <input type="radio" name="preview-mode" checked={value === mode} onChange={() => onChange(mode)} />
          {LABELS[mode]}
        </label>
      ))}
    </div>
  );
}
