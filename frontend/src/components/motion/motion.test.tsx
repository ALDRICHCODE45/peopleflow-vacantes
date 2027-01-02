import * as React from "react";
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Count } from "./count";
import { crossfade } from "./crossfade";
import { Mark } from "./mark";
import { useSettle } from "./settle";
import { Arriving, Departures } from "./travel";
import { Unfold } from "./unfold";

/** jsdom has no geometry nor movement: each element says where it is with `data-at="x,y"`, and `data-mid="x,y"` how far a movement has it from there right now. What is played is written down. */
const running = new WeakMap<Element, { playState: string; currentTime: number | null }>();
let played: { on: HTMLElement; frames: Keyframe[]; finish: () => void }[] = [], reduced = false;
beforeEach(() => {
  played = []; reduced = false;
  Element.prototype.animate = function (this: HTMLElement, frames: Keyframe[]) { const one = { onfinish: null as (() => void) | null, oncancel: null as (() => void) | null, currentTime: 90 as number | null, playState: "running", cancel: () => { one.playState = "idle"; }, play: () => { one.playState = "running"; } }; running.set(this, one); played.push({ on: this, frames, finish: () => one.onfinish?.() }); return one as unknown as Animation; } as never;
  window.matchMedia = ((query: string) => ({ matches: query.includes("reduce") && reduced, addEventListener() {}, removeEventListener() {} })) as never;
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) { const read = (name: string) => (this.getAttribute(name) ?? "0,0").split(",").map(Number), [left, top] = read("data-at"), [dx, dy] = running.get(this)?.playState === "running" ? read("data-mid") : [0, 0], x = left + dx, y = top + dy; return new DOMRect(x, y, 100, 20); });
  globalThis.DOMRect ??= class { constructor(public x = 0, public y = 0, public width = 0, public height = 0) {} get left() { return this.x; } get top() { return this.y; } get right() { return this.x + this.width; } get bottom() { return this.y + this.height; } } as never;
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); delete (Element.prototype as { animate?: unknown }).animate; delete (document as { startViewTransition?: unknown }).startViewTransition; });
const first = (frames: Keyframe[]) => String(frames[0].transform);

describe("a list that settles", () => {
  function List({ items, off }: { items: [id: string, at: string][]; off?: boolean }) {
    const box = React.useRef<HTMLUListElement>(null); useSettle(box, off);
    return <ul ref={box}>{items.map(([id, at]) => <li key={id} data-settle={id} data-at={at}>{id}</li>)}</ul>;
  }
  it("takes what changed place from where it was, and brings in what is new", () => {
    const { rerender } = render(<List items={[["a", "0,0"], ["b", "0,20"], ["c", "0,40"]]} />);
    expect(played).toHaveLength(0);
    rerender(<List items={[["b", "0,0"], ["c", "0,20"], ["d", "0,40"]]} />);
    expect(played.map(({ on, frames }) => [on.textContent, first(frames)])).toEqual([["b", "translate(0px, 20px)"], ["c", "translate(0px, 20px)"], ["d", "scale(0.97)"]]);
  });
  it("drawn again half way, goes on as it was; and when its place changes again, it leaves from where it is seen", () => {
    const { rerender } = render(<List items={[["a", "0,0"], ["b", "0,20"]]} />), b = screen.getByText("b");
    rerender(<List items={[["b", "0,0"], ["a", "0,20"]]} />);
    played = [];
    b.dataset.mid = "0,15";
    rerender(<List items={[["b", "0,0"], ["a", "0,20"]]} />); rerender(<List items={[["b", "0,0"], ["a", "0,20"]]} />);
    expect(played).toHaveLength(0);
    expect(running.get(b)).toMatchObject({ playState: "running", currentTime: 90 });
    rerender(<List items={[["a", "0,0"], ["b", "0,40"]]} />);
    expect(played.filter(({ on }) => on === b).map(({ frames }) => first(frames))).toEqual(["translate(0px, -25px)"]);
  });
  it("is still while somebody drags, with less motion, and when it is another list", () => {
    const { rerender } = render(<List items={[["a", "0,0"], ["b", "0,20"]]} />);
    rerender(<List off items={[["b", "0,0"], ["a", "0,20"]]} />);
    reduced = true;
    rerender(<List items={[["a", "0,0"], ["b", "0,20"]]} />);
    reduced = false;
    rerender(<List items={["p", "q", "r", "s", "t"].map((id, index) => [id, `0,${index * 20}`])} />);
    expect(played).toHaveLength(0);
  });
  it("goes over everything from one column to another, from where the hand let it go", () => {
    let letGo: ReturnType<typeof useSettle>;
    function Board({ inSecond }: { inSecond: boolean }) {
      const box = React.useRef<HTMLDivElement>(null); letGo = useSettle(box);
      const card = <p data-settle="ana" id="ana" data-at={inSecond ? "200,0" : "0,0"}>Ana</p>;
      return <div ref={box}><div data-settle-box="">{!inSecond && card}</div><div data-settle-box="" data-at="200,0">{inSecond && card}</div></div>;
    }
    const { rerender } = render(<Board inSecond={false} />);
    act(() => letGo("ana", { left: 180, top: 50 }));
    rerender(<Board inSecond />);
    const copy = document.querySelector("[data-slot=flying]") as HTMLElement;
    expect(copy).toHaveAttribute("aria-hidden", "true");
    expect(copy.id).toBe("");
    expect(copy.style.transform).toBe("translate(180px, 50px)");
    // It lands by itself, and the real one is seen again.
    return vi.waitFor(() => { expect(copy.isConnected).toBe(false); expect(document.getElementById("ana")?.style.opacity).toBe(""); });
  });
});

describe("the title that travels", () => {
  const Page = ({ open, id = "vacancy:1" }: { open: boolean; id?: string }) => <><Departures /><a data-travel="vacancy:1" href="#x" data-at="10,300"><b data-travel-name="" data-at="40,310">Cajera</b></a>{open && <h1><Arriving id={id}>Cajera</Arriving></h1>}</>;
  const copies = () => document.querySelectorAll("[data-slot=travel]");
  it("goes from the name of the card to the one of the view, and the real one is there all the time", () => {
    const { rerender } = render(<Page open={false} />);
    fireEvent.click(screen.getByText("Cajera"), { detail: 1 });
    rerender(<Page open />);
    expect(copies()).toHaveLength(1);
    expect(first(played[0].frames)).toContain("translate(40px, 310px)");
    expect(screen.getByRole("heading", { name: "Cajera" })).toBeInTheDocument();
    act(() => played[0].finish());
    expect(copies()).toHaveLength(0);
  });
  it("does not when it was opened with the keyboard, it is another thing, or it took too long", () => {
    const { rerender } = render(<Page open={false} />);
    fireEvent.click(screen.getByText("Cajera"), { detail: 0 }); rerender(<Page open />); rerender(<Page open={false} />);
    fireEvent.click(screen.getByText("Cajera"), { detail: 1 }); rerender(<Page open id="vacancy:2" />); rerender(<Page open={false} />);
    fireEvent.click(screen.getByText("Cajera"), { detail: 1 });
    const now = performance.now(); vi.spyOn(performance, "now").mockReturnValue(now + 5_000);
    rerender(<Page open />);
    expect(copies()).toHaveLength(0);
  });
});

describe("the mark of what is chosen", () => {
  const Strip = ({ chosen }: { chosen: number }) => <div role="group">{<Mark className="bg-card" />}{[0, 1].map(index => <button key={index} aria-pressed={index === chosen}>{index}</button>)}</div>;
  it("follows whoever is chosen, and steps aside where there is nothing to measure", async () => {
    const size = { configurable: true, get(this: HTMLElement) { return this.tagName === "BUTTON" ? 50 : 0; } };
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", size);
    Object.defineProperty(HTMLElement.prototype, "offsetLeft", { configurable: true, get(this: HTMLElement) { return this.textContent === "1" ? 60 : 0; } });
    const { rerender } = render(<Strip chosen={0} />), strip = screen.getByRole("group"), mark = strip.firstElementChild as HTMLElement;
    expect(strip.dataset.marked).toBe("box");
    expect(mark.style.transform).toBe("translate(0px, 0px)");
    rerender(<Strip chosen={1} />);
    await vi.waitFor(() => expect(mark.style.transform).toBe("translate(60px, 0px)"));
    rerender(<Strip chosen={9} />);
    await vi.waitFor(() => expect(strip.dataset.marked).toBeUndefined());
    delete (HTMLElement.prototype as { offsetWidth?: unknown }).offsetWidth; delete (HTMLElement.prototype as { offsetLeft?: unknown }).offsetLeft;
  });
});

describe("one view into the next", () => {
  let land = () => {};
  afterEach(async () => { land(); await Promise.resolve(); await Promise.resolve(); });
  const click = new MouseEvent("click", { detail: 1 }), turns = () => { const finished = new Promise<void>(resolve => { land = resolve; }); const start = vi.fn((update: () => void) => { update(); return { ready: Promise.resolve(), updateCallbackDone: Promise.resolve(), finished }; }); (document as { startViewTransition?: unknown }).startViewTransition = start; return start; };
  it("always changes, and turns only when it is started with the pointer", () => {
    const change = vi.fn();
    crossfade(change, click);
    const start = turns();
    crossfade(change, new MouseEvent("click", { detail: 0 })); crossfade(change, new KeyboardEvent("keydown"));
    reduced = true; crossfade(change, click); reduced = false;
    expect(start).not.toHaveBeenCalled();
    crossfade(change, click);
    expect(start).toHaveBeenCalledTimes(1);
    // While one is turning the next change does not wait for it.
    crossfade(change, click);
    expect(start).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledTimes(6);
  });
  it("keeps the order of two quick changes: the last one wins, though the browser had not taken its picture yet", () => {
    let picture!: () => void; const finished = new Promise<void>(resolve => { land = resolve; }), seen: string[] = [];
    (document as unknown as { startViewTransition: unknown }).startViewTransition = (update: () => void) => { picture = update; return { finished, ready: finished, updateCallbackDone: finished }; };
    crossfade(() => seen.push("first"), click); crossfade(() => seen.push("second"), click); crossfade(() => seen.push("with the keyboard"), new KeyboardEvent("keydown"));
    picture();
    expect(seen).toEqual(["first", "second", "with the keyboard"]);
    crossfade(() => seen.push("while it turns"), click);
    expect(seen.at(-1)).toBe("while it turns");
  });
});

it("moves a figure up when it grows and down when it goes down, never the first time", () => {
  const { rerender } = render(<Count value={3} />);
  expect(played).toHaveLength(0);
  rerender(<Count value={4} />); rerender(<Count value={4} />); rerender(<Count value={2}>dos</Count>);
  expect(played.map(({ frames }) => first(frames))).toEqual(["translateY(45%)", "translateY(-45%)"]);
  expect(screen.getByText("dos")).toBeInTheDocument();
});

describe("what unfolds", () => {
  it("leaves with the last thing it had, without being reachable, and then it is gone", () => {
    vi.useFakeTimers();
    const { rerender, container } = render(<Unfold open><a href="#x">Uno</a></Unfold>);
    rerender(<Unfold open={false}>{null}</Unfold>);
    expect(container).toHaveTextContent("Uno");
    expect(container.firstElementChild).toHaveAttribute("inert");
    act(() => { vi.advanceTimersByTime(300); });
    expect(container).toBeEmptyDOMElement();
  });
  it("is gone at once with less motion", () => {
    reduced = true;
    const { rerender, container } = render(<Unfold open>Uno</Unfold>);
    rerender(<Unfold open={false}>{null}</Unfold>);
    expect(container).toBeEmptyDOMElement();
  });
});
