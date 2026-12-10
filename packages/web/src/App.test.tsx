import { afterEach, describe, it, expect } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { App } from "./App";
import { contextOf } from "./test/fakeCanvas";
import { openTab } from "./test/openTab";

describe("App", () => {
  it("renders the page and draws the default scene to the canvas", () => {
    render(<App />);
    const el = document.querySelector("canvas") as HTMLCanvasElement;
    expect(el).not.toBeNull();
    const ctx = contextOf(el);
    expect(ctx.fillRect).toHaveBeenCalled(); // the background
    expect(ctx.fill).toHaveBeenCalled(); // at least one shape
    expect(el.width).toBe(600);
  });

  it("shows no error for the default scene", () => {
    render(<App />);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("renders the resize separator between the image pane and the controls", () => {
    render(<App />);
    expect(screen.getByRole("separator", { name: "Resize panes" })).toBeTruthy();
    expect(screen.getByLabelText("Generated image")).toBeTruthy();
    expect(screen.getByLabelText("Columns")).toBeTruthy();
  });
});

describe("options tabs", () => {
  const selectedTab = () => within(screen.getByRole("tablist", { name: "Options" })).getByRole("tab", { selected: true }).textContent;
  const heading = (name: string) => screen.queryByRole("heading", { name });
  // The Grid and Background panels have no heading: find them by a field (hidden panels are left out of role queries).
  const gridField = () => screen.queryByRole("combobox", { name: "Grid" });
  const backgroundField = () => screen.queryByRole("textbox", { name: "Background hue" });

  afterEach(() => window.history.replaceState(null, "", "/"));

  it("starts on Gen config: the layers are there, the grid is not", () => {
    render(<App agentEnabled={false} />);
    expect(selectedTab()).toBe("Gen config");
    expect(screen.getByRole("combobox", { name: "Layer" })).toBeTruthy();
    expect(heading("Sliders")).toBeTruthy();
    expect(gridField()).toBeNull();
    expect(heading("Presets")).toBeNull();
    expect(heading("Export image")).toBeNull();
    expect(backgroundField()).toBeNull();
  });

  it("shows Presets, Grid, Background and Scene JSON in Setup", () => {
    render(<App agentEnabled={false} />);
    openTab("Setup");
    expect(selectedTab()).toBe("Setup");
    expect(heading("Presets")).toBeTruthy();
    expect(gridField()).toBeTruthy();
    expect(backgroundField()).toBeTruthy();
    expect(screen.getByLabelText("Scene JSON")).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Layer" })).toBeNull();
    expect(heading("Sliders")).toBeNull();
    expect(heading("Export image")).toBeNull();
  });

  it("shows the layers and the sliders in Gen config", () => {
    render(<App agentEnabled={false} />);
    openTab("Setup");
    openTab("Gen config");
    expect(screen.getByRole("combobox", { name: "Layer" })).toBeTruthy();
    expect(heading("Sliders")).toBeTruthy();
    expect(gridField()).toBeNull();
    expect(heading("Presets")).toBeNull();
  });

  it("shows the export panel and the JSON export and import in Export", () => {
    render(<App agentEnabled={false} />);
    openTab("Export");
    expect(heading("Export image")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Export JSON" })).toBeTruthy();
    expect(screen.getByLabelText("Paste preset JSON")).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Layer" })).toBeNull();
    expect(gridField()).toBeNull();
  });

  it("keeps a scene error in the status bar on every tab", () => {
    render(<App agentEnabled={false} />);
    openTab("Setup");
    fireEvent.change(screen.getByLabelText("Rows"), { target: { value: "" } });
    const main = () => within(screen.getByRole("main"));
    expect(main().getByRole("alert").textContent).toMatch(/Rows must be a number/);
    openTab("Export");
    expect(main().getByRole("alert").textContent).toMatch(/Rows must be a number/);
    openTab("Gen config");
    expect(main().getByRole("alert").textContent).toMatch(/Rows must be a number/);
  });

  it("keeps Scene JSON text typed in Setup while another tab is open", () => {
    render(<App agentEnabled={false} />);
    openTab("Setup");
    fireEvent.change(screen.getByLabelText("Scene JSON"), { target: { value: '{ "my": "draft' } });
    openTab("Export");
    openTab("Setup");
    expect((screen.getByLabelText("Scene JSON") as HTMLTextAreaElement).value).toBe('{ "my": "draft');
  });

  it("puts the Agent link panel first in Setup when the agent is enabled", () => {
    render(<App agentEnabled />);
    expect(heading("Agent link")).toBeNull();
    openTab("Setup");
    const setup = within(screen.getByRole("tabpanel", { name: "Setup" }));
    expect(setup.getByRole("heading", { name: "Agent link" })).toBeTruthy();
    const headings = setup.getAllByRole("heading").map((h) => h.textContent);
    expect(headings[0]).toBe("Agent link");
  });

  it("leaves the Agent link panel out when the agent is disabled", () => {
    render(<App agentEnabled={false} />);
    openTab("Setup");
    expect(heading("Agent link")).toBeNull();
  });

  it("opens Setup when a link arrives in the address bar of the open page", () => {
    render(<App agentEnabled />);
    expect(selectedTab()).toBe("Gen config");
    act(() => {
      window.history.pushState(null, "", "/#bridge=4321&token=tok_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(selectedTab()).toBe("Setup");
    expect(heading("Agent link")).toBeTruthy();
  });

  it("opens Setup at load when the page was opened with a link", () => {
    window.history.replaceState(null, "", "/#bridge=4321&token=tok_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123");
    render(<App agentEnabled />);
    expect(selectedTab()).toBe("Setup");
  });
});

describe("spotlight banner", () => {
  it("appears in the render bar while a layer is spotlit and goes away on Clear", () => {
    render(<App />);
    expect(screen.queryByRole("button", { name: "Clear spotlight" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Spotlight layer" }));
    expect(screen.getByRole("status").textContent).toMatch(/^Spotlight: /);
    expect(screen.getByRole("button", { name: "Remove spotlight" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Clear spotlight" }));
    expect(screen.queryByRole("button", { name: "Clear spotlight" })).toBeNull();
    expect(screen.getByRole("button", { name: "Spotlight layer" })).toBeTruthy();
  });
});
