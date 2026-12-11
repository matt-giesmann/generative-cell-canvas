import type { Edit } from "@gcc/bridge";

const MAX_CHARS = 80;
const MAX_NAME = 20;
const short = (s: string) => (s.length > MAX_NAME ? `${s.slice(0, MAX_NAME - 3)}...` : s);

/** What one operation touches, in the app's words (layers are shown 1-based there). */
function target(e: Edit): string {
  switch (e.op) {
    case "setFormula":
      return `layer ${e.layer + 1} ${short(e.property)}`;
    case "setShape":
      return e.shape === "custom" && e.polygon !== undefined ? `set layer ${e.layer + 1} to polygon ${short(e.polygon)}` : `layer ${e.layer + 1} shape`;
    case "setLayerName":
      return e.name.trim() === "" ? `cleared the name of layer ${e.layer + 1}` : `renamed layer ${e.layer + 1} to ${short(e.name.trim())}`;
    case "setLayerHidden":
      return `${e.hidden ? "hid" : "showed"} layer ${e.layer + 1}`;
    case "addLayer":
      return "add layer";
    case "removeLayer":
      return `remove layer ${e.layer + 1}`;
    case "moveLayer":
      return `move layer ${e.layer + 1}`;
    case "addSlider":
      return `add slider ${short(e.name)}`;
    case "setSlider":
      return `slider ${short(e.name)}`;
    case "removeSlider":
      return `remove slider ${short(e.name)}`;
    case "addEquation":
      return `added equation ${short(e.name)}`;
    case "setEquation":
      return e.newName !== undefined && e.newName !== e.name && e.formula === undefined
        ? `renamed equation ${short(e.name)} to ${short(e.newName)}`
        : `changed equation ${short(e.name)}`;
    case "removeEquation":
      return `removed equation ${short(e.name)}`;
    case "addPolygon":
      return `added polygon ${short(e.name)}`;
    case "setPolygon":
      return e.newName !== undefined && e.newName.trim() !== e.name && e.points === undefined && e.path === undefined && e.fillRule === undefined
        ? `renamed polygon ${short(e.name)} to ${short(e.newName.trim())}`
        : `edited polygon ${short(e.name)}`;
    case "removePolygon":
      return `removed polygon ${short(e.name)}`;
    case "addGuide":
      return `added guide ${short(e.name)}`;
    case "setGuide":
      return e.newName !== undefined && e.newName !== e.name && e.path === undefined
        ? `renamed guide ${short(e.name)} to ${short(e.newName)}`
        : `edited guide ${short(e.name)}`;
    case "removeGuide":
      return `removed guide ${short(e.name)}`;
    case "setGrid":
      return "grid";
    case "setSeed":
      return "seed";
    case "setBackground":
      return "background";
  }
}

/** The badge's "Last change" line for a batch: "3 edits: layer 1 size, seed, background", at most 80 characters. */
export function summarizeEdits(edits: readonly Edit[]): string {
  const targets = [...new Set(edits.map(target))];
  const text = `${edits.length} edit${edits.length === 1 ? "" : "s"}: ${targets.join(", ")}`;
  return text.length <= MAX_CHARS ? text : `${text.slice(0, MAX_CHARS - 3)}...`;
}
