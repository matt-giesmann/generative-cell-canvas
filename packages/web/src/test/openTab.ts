import { fireEvent, screen, within } from "@testing-library/react";
/** Switch the options pane to a tab by its label ("Setup", "Gen config" or "Export"). */
export const openTab = (name: string) => fireEvent.click(screen.getByRole("tab", { name }));
/** The layer tabs only (the options pane has tabs of its own). */
export const layerTabs = () => within(screen.getByRole("tablist", { name: "Layers" })).getAllByRole("tab");
