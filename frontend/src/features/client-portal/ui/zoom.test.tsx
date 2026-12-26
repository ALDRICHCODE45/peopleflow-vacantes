import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { clamp, keepPoint, useZoom } from "./zoom";

function Photo({ active = true }: { active?: boolean }) {
  const { box, sheet, scale, by } = useZoom(active);
  return <><div ref={box} data-testid="box"><div ref={sheet} data-testid="sheet" /></div><output>{scale}</output><button onClick={() => by(1.5)}>in</button><button onClick={() => by(1 / 1.5)}>out</button></>;
}
const scale = () => Number(screen.getByRole("status").textContent);
const finger = (x: number, y: number) => ({ clientX: x, clientY: y });
const touch = (type: "touchStart" | "touchMove" | "touchEnd", touches: object[], changedTouches: object[] = touches) => fireEvent[type](screen.getByTestId("box"), { touches, changedTouches });
const tap = (x: number, y: number) => { touch("touchStart", [finger(x, y)]); touch("touchEnd", [], [finger(x, y)]); };

afterEach(cleanup);

describe("the arithmetic", () => {
  it("stays between one and four", () => { expect([clamp(0.2), clamp(2), clamp(9)]).toEqual([1, 2, 4]); });
  it("keeps what is under the fingers under the fingers, also when they travel", () => {
    expect(keepPoint({ x: 0, y: 100 }, { x: 200, y: 300 }, { x: 200, y: 300 }, 2)).toEqual({ x: 200, y: 500 });
    expect(keepPoint({ x: 0, y: 100 }, { x: 200, y: 300 }, { x: 150, y: 280 }, 2)).toEqual({ x: 250, y: 520 });
    expect(keepPoint({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 10, y: 10 }, 1)).toEqual({ x: 0, y: 0 });
  });
});

describe("two fingers", () => {
  it("zooms as much as they open, and keeps it although they leave one at a time", () => {
    render(<Photo />);
    touch("touchStart", [finger(100, 100), finger(200, 100)]);
    touch("touchMove", [finger(50, 100), finger(250, 100)]);
    expect(screen.getByTestId("sheet").style.transform).toBe("translate(0px, 0px) scale(2)");
    touch("touchEnd", [finger(50, 100)], [finger(250, 100)]);
    touch("touchEnd", [], [finger(50, 100)]);
    expect(scale()).toBe(2);
    expect(screen.getByTestId("sheet").style.width).toBe("200%");
    expect(screen.getByTestId("sheet").style.transform).toBe("");
    expect([screen.getByTestId("box").scrollLeft, screen.getByTestId("box").scrollTop]).toEqual([150, 100]);
  });

  it("goes on from where it was, never beyond the ends", () => {
    render(<Photo />);
    const pinch = (from: number, to: number) => { touch("touchStart", [finger(0, 0), finger(from, 0)]); touch("touchMove", [finger(0, 0), finger(to, 0)]); touch("touchEnd", [], [finger(0, 0), finger(to, 0)]); };
    pinch(100, 150); expect(scale()).toBe(1.5);
    pinch(100, 200); expect(scale()).toBe(3);
    pinch(100, 900); expect(scale()).toBe(4);
    pinch(400, 10); expect(scale()).toBe(1);
  });

  it("does not let the browser zoom the page nor the sheet follow, and leaves one finger alone", () => {
    render(<Photo />);
    // fireEvent answers false when somebody prevented it.
    expect(touch("touchStart", [finger(0, 0)])).toBe(true);
    expect(touch("touchMove", [finger(0, 40)])).toBe(true);
    expect(touch("touchStart", [finger(0, 0), finger(100, 0)])).toBe(false);
    expect(touch("touchMove", [finger(0, 0), finger(150, 0)])).toBe(false);
    expect(fireEvent(screen.getByTestId("box"), new Event("gesturestart", { cancelable: true, bubbles: true }))).toBe(false);
  });
});

describe("one finger, the mouse and the keyboard", () => {
  it("a double tap goes in and comes back, but not after dragging or pinching", () => {
    render(<Photo />);
    tap(100, 100); tap(104, 98); expect(scale()).toBe(2.5);
    tap(100, 100); tap(100, 100); expect(scale()).toBe(1);
    touch("touchStart", [finger(0, 0)]); touch("touchMove", [finger(0, 60)]); touch("touchEnd", [], [finger(0, 60)]); tap(0, 60);
    expect(scale()).toBe(1);
    tap(10, 10); tap(200, 200);
    expect(scale()).toBe(1);
  });

  it("the wheel zooms only with Ctrl, which a trackpad pinch also sends", () => {
    render(<Photo />);
    expect(fireEvent.wheel(screen.getByTestId("box"), { deltaY: -100 })).toBe(true);
    expect(scale()).toBe(1);
    expect(fireEvent.wheel(screen.getByTestId("box"), { deltaY: -100, ctrlKey: true })).toBe(false);
    expect(scale()).toBeCloseTo(1.65, 2);
  });

  it("has +, - and 0, and steps for the buttons", () => {
    render(<Photo />);
    const box = screen.getByTestId("box");
    fireEvent.keyDown(box, { key: "+" }); fireEvent.keyDown(box, { key: "=" }); expect(scale()).toBe(2.25);
    fireEvent.keyDown(box, { key: "-" }); expect(scale()).toBe(1.5);
    fireEvent.keyDown(box, { key: "0" }); expect(scale()).toBe(1);
    act(() => screen.getByText("in").click()); expect(scale()).toBe(1.5);
    act(() => screen.getByText("out").click()); expect(scale()).toBe(1);
  });

  it("starts again at one with another document", () => {
    const view = render(<Photo />);
    act(() => screen.getByText("in").click());
    view.rerender(<Photo active={false} />); view.rerender(<Photo />);
    expect(scale()).toBe(1);
    expect(screen.getByTestId("sheet").style.width).toBe("100%");
  });
});
