import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

// The region never navigates itself, so the suite drives the pathname hook directly.
const { pathnameMock } = vi.hoisted(() => ({ pathnameMock: vi.fn<() => string | null>(() => "/empresa/dashboard") }));
vi.mock("next/navigation", () => ({ usePathname: () => pathnameMock() }));

import { DashboardScrollArea } from "./dashboard-scroll-area";

const region = (slot: string) => document.querySelector(`[data-slot='${slot}']`) as HTMLElement;
const baseTokens = (el: Element) => el.className.split(/\s+/).filter((token) => !token.includes(":"));

afterEach(() => {
  cleanup();
  pathnameMock.mockReset();
  pathnameMock.mockReturnValue("/empresa/dashboard");
});

describe("DashboardScrollArea", () => {
  it("is the md-only card scroller under the pinned header and leaves phones on the document scroll", async () => {
    render(<DashboardScrollArea slot="employer-scroll-area"><p>contenido</p></DashboardScrollArea>);
    await waitFor(() => expect(region("employer-scroll-area")).not.toBeNull());
    expect(region("employer-scroll-area")).toHaveClass(
      "flex", "flex-1", "flex-col", "md:mt-(--header-height)", "md:h-[calc(100dvh-1.5rem-var(--header-height))]",
      "md:min-h-0", "md:flex-none", "md:overflow-y-auto", "md:overscroll-contain", "md:rounded-b-3xl",
    );
    // No positioning: the absolute header must resolve against the inset, not the scroller.
    expect(region("employer-scroll-area")).not.toHaveClass("relative");
    expect(baseTokens(region("employer-scroll-area")).filter((token) => /^(h-|overflow|overscroll|mt-|relative)/.test(token))).toEqual([]);
  });

  it("keeps the position on a same-route render and returns to the top on a pathname change", async () => {
    const { rerender } = render(<DashboardScrollArea slot="employer-scroll-area"><p>a</p></DashboardScrollArea>);
    await waitFor(() => expect(region("employer-scroll-area")).not.toBeNull());
    region("employer-scroll-area").scrollTop = 360;
    rerender(<DashboardScrollArea slot="employer-scroll-area"><p>b</p></DashboardScrollArea>);
    await waitFor(() => expect(region("employer-scroll-area").scrollTop).toBe(360));
    pathnameMock.mockReturnValue("/empresa/vacantes");
    rerender(<DashboardScrollArea slot="employer-scroll-area"><p>c</p></DashboardScrollArea>);
    await waitFor(() => expect(region("employer-scroll-area").scrollTop).toBe(0));
  });
});
