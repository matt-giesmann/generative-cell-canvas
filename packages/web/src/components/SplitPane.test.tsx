import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { SplitPane, clampPaneWidth, MIN_LEFT, MIN_RIGHT } from "./SplitPane";

describe("clampPaneWidth", () => {
  it("keeps the left pane between its minimum and what leaves room for the right pane", () => {
    expect(clampPaneWidth(10, 1200)).toBe(MIN_LEFT);
    expect(clampPaneWidth(5000, 1200)).toBe(1200 - MIN_RIGHT);
    expect(clampPaneWidth(700, 1200)).toBe(700);
  });
  it("never goes below the left minimum even when the container is tiny", () => {
    expect(clampPaneWidth(500, 100)).toBe(MIN_LEFT);
  });
});

describe("SplitPane", () => {
  it("renders both panes and an accessible separator", () => {
    render(<SplitPane left={<p>image</p>} right={<p>controls</p>} />);
    expect(screen.getByText("image")).toBeTruthy();
    expect(screen.getByText("controls")).toBeTruthy();
    const sep = screen.getByRole("separator");
    expect(sep.getAttribute("aria-orientation")).toBe("vertical");
    expect(sep.getAttribute("tabindex")).toBe("0");
  });

  it("resizes with the arrow keys", () => {
    render(<SplitPane left={<p>a</p>} right={<p>b</p>} initialLeft={600} />);
    const sep = screen.getByRole("separator");
    const start = Number(sep.getAttribute("aria-valuenow"));
    fireEvent.keyDown(sep, { key: "ArrowRight" });
    expect(Number(sep.getAttribute("aria-valuenow"))).toBeGreaterThan(start);
    fireEvent.keyDown(sep, { key: "ArrowLeft" });
    fireEvent.keyDown(sep, { key: "ArrowLeft" });
    expect(Number(sep.getAttribute("aria-valuenow"))).toBeLessThan(start);
  });

  it("stops at the minimum width", () => {
    render(<SplitPane left={<p>a</p>} right={<p>b</p>} initialLeft={MIN_LEFT} />);
    const sep = screen.getByRole("separator");
    fireEvent.keyDown(sep, { key: "ArrowLeft" });
    expect(Number(sep.getAttribute("aria-valuenow"))).toBe(MIN_LEFT);
  });

  it("drags with the pointer, clamped to the minimums", () => {
    render(<SplitPane left={<p>a</p>} right={<p>b</p>} initialLeft={600} />);
    const sep = screen.getByRole("separator");
    fireEvent.pointerDown(sep, { pointerId: 1 });
    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 400 });
    expect(Number(sep.getAttribute("aria-valuenow"))).toBe(400);
    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 5 });
    expect(Number(sep.getAttribute("aria-valuenow"))).toBe(MIN_LEFT);
    fireEvent.pointerUp(sep, { pointerId: 1 });
    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 700 });
    expect(Number(sep.getAttribute("aria-valuenow"))).toBe(MIN_LEFT); // not dragging any more
  });

  it("ignores a non-primary button, and stops dragging on pointercancel", () => {
    render(<SplitPane left={<p>a</p>} right={<p>b</p>} initialLeft={600} />);
    const sep = screen.getByRole("separator");
    fireEvent.pointerDown(sep, { pointerId: 1, button: 2 });
    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 400 });
    expect(Number(sep.getAttribute("aria-valuenow"))).toBe(600);
    fireEvent.pointerDown(sep, { pointerId: 1, button: 0 });
    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 400 });
    expect(Number(sep.getAttribute("aria-valuenow"))).toBe(400);
    fireEvent.pointerCancel(sep, { pointerId: 1 });
    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 500 });
    expect(Number(sep.getAttribute("aria-valuenow"))).toBe(400);
  });
});

describe("SplitPane container width", () => {
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
  let width = 1200;
  const stub = () =>
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => width });
  afterEach(() => {
    if (original) Object.defineProperty(HTMLElement.prototype, "clientWidth", original);
    else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
    vi.restoreAllMocks();
  });
  const resizeTo = (w: number) => { width = w; act(() => { window.dispatchEvent(new Event("resize")); }); };

  it("clamps to a narrow container and restores the preferred width when it grows back", () => {
    width = 1200; stub();
    render(<SplitPane left={<p>a</p>} right={<p>b</p>} initialLeft={800} />);
    const sep = screen.getByRole("separator");
    expect(Number(sep.getAttribute("aria-valuenow"))).toBe(800);
    expect(Number(sep.getAttribute("aria-valuemax"))).toBe(1200 - MIN_RIGHT);
    resizeTo(900);
    expect(Number(sep.getAttribute("aria-valuenow"))).toBe(900 - MIN_RIGHT);
    expect(Number(sep.getAttribute("aria-valuemax"))).toBe(900 - MIN_RIGHT);
    resizeTo(1200);
    expect(Number(sep.getAttribute("aria-valuenow"))).toBe(800);
  });

  it("clamps a drag to the upper limit", () => {
    width = 1000; stub();
    render(<SplitPane left={<p>a</p>} right={<p>b</p>} initialLeft={600} />);
    const sep = screen.getByRole("separator");
    fireEvent.pointerDown(sep, { pointerId: 1 });
    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 5000 });
    expect(Number(sep.getAttribute("aria-valuenow"))).toBe(1000 - MIN_RIGHT);
  });

  it("removes the resize listener on unmount", () => {
    width = 1000; stub();
    const remove = vi.spyOn(window, "removeEventListener");
    const { unmount } = render(<SplitPane left={<p>a</p>} right={<p>b</p>} />);
    unmount();
    expect(remove).toHaveBeenCalledWith("resize", expect.any(Function));
  });
});
