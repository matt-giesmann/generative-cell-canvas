import { useRef, type KeyboardEvent, type ReactNode } from "react";

export interface OptionsTab {
  id: string;
  label: string;
  content: ReactNode;
}

export function OptionsTabs({
  tabs,
  selected,
  onSelect,
  before,
}: {
  tabs: OptionsTab[];
  selected: string;
  onSelect: (id: string) => void;
  /** Always-visible content pinned above the tab strip (it stays put while the panels scroll). */
  before?: ReactNode;
}) {
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const go = (to: number) => {
    onSelect(tabs[to].id);
    tabRefs.current[to]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent, i: number) => {
    const n = tabs.length;
    const to =
      e.key === "ArrowRight" ? (i + 1) % n : e.key === "ArrowLeft" ? (i - 1 + n) % n :
      e.key === "Home" ? 0 : e.key === "End" ? n - 1 : null;
    if (to === null) return;
    e.preventDefault();
    go(to);
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="sticky top-0 z-10 flex flex-col gap-2 bg-neutral-950 pb-2">
      {before}
      <div role="tablist" aria-label="Options" className="flex gap-1">
        {tabs.map((tab, i) => (
          <button
            key={tab.id}
            ref={(el) => { tabRefs.current[i] = el; }}
            id={`options-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={tab.id === selected}
            aria-controls={`options-panel-${tab.id}`}
            tabIndex={tab.id === selected ? 0 : -1}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={`rounded border px-2 py-1 text-sm ${
              tab.id === selected ? "border-sky-500 bg-neutral-800" : "border-neutral-700 hover:bg-neutral-800"
            }`}
            onClick={() => onSelect(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          id={`options-panel-${tab.id}`}
          role="tabpanel"
          aria-labelledby={`options-tab-${tab.id}`}
          hidden={tab.id !== selected}
          className="flex flex-col gap-4"
        >
          {tab.content}
        </div>
      ))}
    </div>
  );
}
