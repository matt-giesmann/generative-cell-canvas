import type { ReactNode } from "react";

/** A 16 px line icon; decorative (the button carries the name). */
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

export const PlusIcon = () => <Icon><path d="M8 3v10M3 8h10" /></Icon>;
export const TrashIcon = () => <Icon><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5M7 7v4M9 7v4" /></Icon>;
export const ArrowUpIcon = () => <Icon><path d="M8 13V3M4 7l4-4 4 4" /></Icon>;
export const ArrowDownIcon = () => <Icon><path d="M8 3v10M4 9l4 4 4-4" /></Icon>;
