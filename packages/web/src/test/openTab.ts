import { fireEvent, screen, within } from "@testing-library/react";
/** Switch the options pane to a tab by its label ("Setup", "Gen config" or "Export"). */
export const openTab = (name: string) => fireEvent.click(screen.getByRole("tab", { name }));
/** The layer dropdown of the layer row. */
export const layerSelect = () => screen.getByRole("combobox", { name: "Layer" }) as HTMLSelectElement;
/** Its options, one per layer, in draw order. */
export const layerOptions = () => within(layerSelect()).queryAllByRole("option") as HTMLOptionElement[];
/** Index of the selected layer (-1 when there are none). */
export const selectedLayer = () => layerSelect().selectedIndex;
/** Choose a layer in the dropdown, as the user would. */
export const pickLayer = (index: number) => fireEvent.change(layerSelect(), { target: { value: String(index) } });
