import { useState } from "react";

const parse = (text: string): number | null => {
  if (text.trim() === "") return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
};

interface Props {
  id: string;
  label: string;
  value: number;
  onValue: (n: number) => void;
  /** Rejects a parsed number: it is not reported, the box is marked invalid, and blur reverts it. */
  validate?: (n: number) => boolean;
  className?: string;
}

/**
 * A numeric input that keeps its own text while the user types, so "-", "0." and an empty box
 * are all allowed. It reports a number only when the text parses; on blur, unparsable text
 * reverts to the current value. A new `value` from outside resyncs the text.
 */
export function NumberField({ id, label, value, onValue, validate, className }: Props) {
  const [raw, setRaw] = useState(String(value));
  const [synced, setSynced] = useState(value);
  if (value !== synced) {
    // Adjusting state during render (React's documented pattern for derived state).
    setSynced(value);
    if (parse(raw) !== value) setRaw(String(value));
  }
  const accepted = (text: string): number | null => {
    const n = parse(text);
    return n !== null && (!validate || validate(n)) ? n : null;
  };
  const invalid = raw.trim() !== "" && accepted(raw) === null;
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        aria-invalid={invalid || undefined}
        className={className ?? "w-24 rounded border border-neutral-700 bg-neutral-900 px-2 py-1"}
        value={raw}
        onChange={(e) => {
          setRaw(e.target.value);
          const n = accepted(e.target.value);
          if (n !== null) onValue(n);
        }}
        onBlur={() => {
          if (accepted(raw) === null) setRaw(String(value));
        }}
      />
    </>
  );
}
