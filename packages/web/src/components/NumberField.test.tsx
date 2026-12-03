import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NumberField } from "./NumberField";

function Harness({ initial = 220, spy }: { initial?: number; spy: (n: number) => void }) {
  const [v, setV] = useState(initial);
  return (
    <>
      <NumberField id="f" label="Field" value={v} onValue={(n) => { spy(n); setV(n); }} />
      <button onClick={() => setV(7)}>external</button>
    </>
  );
}
const box = () => screen.getByLabelText("Field") as HTMLInputElement;

describe("NumberField", () => {
  it("types a negative number through the partial '-'", async () => {
    const spy = vi.fn();
    const user = userEvent.setup();
    render(<Harness spy={spy} />);
    await user.clear(box());
    await user.type(box(), "-5");
    expect(box().value).toBe("-5");
    expect(spy.mock.calls.map((c) => c[0])).toEqual([-5]);
  });

  it("lets the box stay empty, then accepts new text", async () => {
    const spy = vi.fn();
    const user = userEvent.setup();
    render(<Harness spy={spy} />);
    await user.click(box());
    await user.keyboard("{Control>}a{/Control}{Backspace}");
    expect(box().value).toBe("");
    expect(spy).not.toHaveBeenCalled();
    await user.type(box(), "30");
    expect(box().value).toBe("30");
    expect(spy).toHaveBeenLastCalledWith(30);
  });

  it("allows a trailing decimal point", async () => {
    const spy = vi.fn();
    const user = userEvent.setup();
    render(<Harness initial={0.3} spy={spy} />);
    await user.clear(box());
    await user.type(box(), "0.");
    expect(box().value).toBe("0.");
    await user.type(box(), "25");
    expect(box().value).toBe("0.25");
    expect(spy).toHaveBeenLastCalledWith(0.25);
  });

  it("marks junk invalid and reverts it on blur", async () => {
    const spy = vi.fn();
    const user = userEvent.setup();
    render(<Harness spy={spy} />);
    await user.clear(box());
    await user.type(box(), "abc");
    expect(box().getAttribute("aria-invalid")).toBe("true");
    await user.tab();
    expect(box().value).toBe("220");
    expect(box().getAttribute("aria-invalid")).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it("resyncs when the value changes from outside", async () => {
    const user = userEvent.setup();
    render(<Harness spy={() => {}} />);
    await user.click(screen.getByRole("button", { name: "external" }));
    expect(box().value).toBe("7");
  });

  it("does not report a number that validate rejects, marks it invalid, and reverts on blur", async () => {
    const spy = vi.fn();
    const user = userEvent.setup();
    render(
      <>
        <NumberField id="f" label="Field" value={5} onValue={spy} validate={(n) => n > 0} />
        <button>other</button>
      </>,
    );
    await user.clear(box());
    await user.type(box(), "-3");
    expect(box().value).toBe("-3");
    expect(box().getAttribute("aria-invalid")).toBe("true");
    expect(spy).not.toHaveBeenCalled();
    await user.tab();
    expect(box().value).toBe("5");
    expect(box().getAttribute("aria-invalid")).toBeNull();
    await user.type(box(), "1");
    expect(spy).toHaveBeenLastCalledWith(51);
  });
});
