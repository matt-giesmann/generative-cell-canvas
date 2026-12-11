import { useState, type Dispatch } from "react";
import { PRESET_LIMITS } from "@gcc/core";
import { NumberField } from "./NumberField";
import { validateSliderName, type Action, type EditorState } from "../state/editorState";

const box = "rounded border border-neutral-700 bg-neutral-900 px-2 py-1";

/** A slider value with as many decimals as its step, so 0.30000000000000004 shows as 0.30. */
export function formatSliderValue(value: number, step: number): string {
  const s = String(step);
  const exp = /e-(\d+)$/.exec(s);
  const decimals = Math.min(6, exp ? Number(exp[1]) : (s.split(".")[1]?.length ?? 0));
  return value.toFixed(decimals);
}

/** The name box: a name that a guide already supplies is kept as a draft with a message and never stored. */
function SliderName({ state, id, name, dispatch }: { state: EditorState; id: number; name: string; dispatch: Dispatch<Action> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const error = draft === null ? null : validateSliderName(state, id, draft);
  const errorId = `slider-${id}-name-error`;
  return (
    <>
      <input type="text" aria-label="Slider name" className={`w-20 ${box} ${error ? "border-red-500" : ""}`} value={draft ?? name}
        aria-invalid={error ? "true" : undefined} aria-describedby={error ? errorId : undefined}
        onChange={(e) => {
          const text = e.target.value;
          if (validateSliderName(state, id, text) === null) { setDraft(null); dispatch({ type: "updateSlider", id, patch: { name: text } }); }
          else setDraft(text);
        }}
        onBlur={() => setDraft(null)} />
      {error && <p id={errorId} role="alert" className="basis-full text-red-400">{error}</p>}
    </>
  );
}

export function SlidersPanel({ state, dispatch }: { state: EditorState; dispatch: Dispatch<Action> }) {
  const names = state.sliders.map((s) => s.name);
  const full = names.length >= PRESET_LIMITS.sliders;
  const duplicates =names.some((n, i) => names.indexOf(n) !== i);
  return (
    <section className="flex flex-col gap-2 text-sm">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Sliders</h2>
        <button type="button" disabled={full} aria-describedby={full ? "slider-limit" : undefined}
          className="rounded border border-neutral-600 px-2 py-1 hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
          onClick={() => dispatch({ type: "addSlider" })}>
          Add slider
        </button>
      </div>
      <p className="text-neutral-400">Use a slider's name in any formula.</p>
      {full && <p id="slider-limit" className="text-amber-300">A scene can have at most {PRESET_LIMITS.sliders} sliders.</p>}
      {duplicates &&<p className="text-amber-300">Duplicate names: the last one is used</p>}
      {state.sliders.map((s) => (
        <div key={s.id} role="group" aria-label={`Slider ${s.name}`} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded border border-neutral-800 p-2">
          <SliderName state={state} id={s.id} name={s.name} dispatch={dispatch} />
          <input type="range" id={`slider-${s.id}-value`} aria-label={`${s.name} value`} className="min-w-24 flex-1"
            min={s.min} max={s.max} step={s.step} value={s.value}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (Number.isFinite(n)) dispatch({ type: "updateSlider", id: s.id, patch: { value: n } });
            }} />
          <output htmlFor={`slider-${s.id}-value`} className="w-14 tabular-nums">{formatSliderValue(s.value, s.step)}</output>
          <button type="button" aria-label={`Remove slider ${s.name}`}
            className="rounded border border-neutral-600 px-2 py-1 hover:bg-neutral-800"
            onClick={() => dispatch({ type: "removeSlider", id: s.id })}>
            x
          </button>
          <div className="flex basis-full flex-wrap items-center gap-x-2 gap-y-1">
            <NumberField id={`slider-${s.id}-min`} label="Slider min" value={s.min} className={`w-16 ${box}`}
              validate={(n) => n < s.max}
              onValue={(n) => dispatch({ type: "updateSlider", id: s.id, patch: { min: n } })} />
            <NumberField id={`slider-${s.id}-max`} label="Slider max" value={s.max} className={`w-16 ${box}`}
              validate={(n) => n > s.min}
              onValue={(n) => dispatch({ type: "updateSlider", id: s.id, patch: { max: n } })} />
            <NumberField id={`slider-${s.id}-step`} label="Slider step" value={s.step} className={`w-16 ${box}`}
              validate={(n) => n > 0}
              onValue={(n) => dispatch({ type: "updateSlider", id: s.id, patch: { step: n } })} />
          </div>
        </div>
      ))}
    </section>
  );
}
