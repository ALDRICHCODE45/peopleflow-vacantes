import { act, render } from "@testing-library/react";
import * as React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { useFocusClearOfSaveBar } from "./use-focus-clear-of-save-bar";

function Form() {
  const form = React.useRef<HTMLFormElement>(null);
  const bar = React.useRef<HTMLDivElement>(null);
  useFocusClearOfSaveBar(form, bar);
  return <form ref={form}><div ref={bar} data-testid="bar" /></form>;
}

afterEach(() => vi.unstubAllGlobals());

it("follows the bar when its height changes without a new focus", () => {
  let notify = () => {};
  const observe = vi.fn();
  const disconnect = vi.fn();
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: () => void) { notify = callback; }
    observe = observe;
    disconnect = disconnect;
  });
  const { container, getByTestId, unmount } = render(<Form />);
  const bar = getByTestId("bar");
  const space = () => container.querySelector("form")!.style.getPropertyValue("--pf-draft-bar-space");
  expect(space()).toBe("32px");
  expect(observe).toHaveBeenCalledWith(bar);

  bar.getBoundingClientRect = () => ({ height: 120 }) as DOMRect;
  act(() => notify());
  expect(space()).toBe("152px");

  unmount();
  expect(disconnect).toHaveBeenCalledOnce();
});
