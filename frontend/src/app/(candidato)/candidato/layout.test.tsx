import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import "@testing-library/jest-dom/vitest";

const { readCookie, pathnameMock } = vi.hoisted(() => ({
  readCookie: vi.fn(),
  pathnameMock: vi.fn<() => string | null>(() => "/candidato/dashboard"),
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => readCookie(name) }) }));
vi.mock("next/navigation", () => ({ usePathname: () => pathnameMock(), useSearchParams: () => new URLSearchParams() }));
// The frame, not identity, is under test here (identity/flow.test.tsx covers the guard's decisions).
vi.mock("@/features/identity/identity-session", () => ({ IdentitySessionProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>, useIdentity: () => ({ status: "ready", result: { ok: true, data: { role: "candidate", user: { id: "candidate-id", email: "ximena@example.com", full_name: "Ximena Ruiz" } } } }) }));
vi.mock("@/features/identity/area-guards", () => ({ CandidateGuard: ({ children }: { children: React.ReactNode }) => <section data-testid="candidate-guard">{children}</section> }));

import PrivateCandidateLayout from "./layout";
import CandidateGroupLayout from "../layout";

function stubBrowserApis() {
  vi.stubGlobal("matchMedia", () => ({
    matches: false, media: "", onchange: null, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: () => false,
  }));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("innerWidth", 1280);
}

/** The whole /candidato/* chain as Next nests it: group layout → private layout → page. */
const tree = async () => CandidateGroupLayout({ children: await PrivateCandidateLayout({ children: <p>contenido</p> }) });
const sidebarState = () => document.querySelector("[data-slot='sidebar']")?.getAttribute("data-state");

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  readCookie.mockReset();
  document.body.innerHTML = "";
});

// odd/tasks/public-board-chrome.md S7: the sidebar preference moved from the group layout (shared with the cached public
// board) to /candidato/*'s own layout; the candidate area must behave exactly as before.
describe("/candidato/* layout owns the candidate frame and its server-read sidebar state", () => {
  beforeEach(stubBrowserApis);

  it("mounts exactly one candidate frame with one main landmark around the guarded route", async () => {
    readCookie.mockReturnValue(undefined);
    render(await tree());
    expect(document.querySelectorAll("[data-slot='sidebar-wrapper']")).toHaveLength(1);
    expect(document.querySelectorAll("main")).toHaveLength(1);
    expect(screen.getByTestId("candidate-guard")).toHaveTextContent("contenido");
    expect(document.querySelector("main")).toContainElement(screen.getByTestId("candidate-guard"));
  });

  it("starts collapsed only for the exact false cookie value", async () => {
    readCookie.mockReturnValue({ value: "false" });
    render(await tree());
    expect(readCookie).toHaveBeenCalledWith("sidebar_state");
    expect(sidebarState()).toBe("collapsed");
  });

  it("starts expanded when the cookie is absent, malformed or true", async () => {
    for (const value of [undefined, { value: "true" }, { value: "0" }, { value: "" }]) {
      readCookie.mockReturnValue(value);
      render(await tree());
      expect(sidebarState(), `cookie ${JSON.stringify(value)}`).toBe("expanded");
      cleanup();
    }
  });

  it.each([["false", "collapsed"], ["true", "expanded"]] as const)("the server HTML already carries the %s preference (no hydration flash)", async (value, state) => {
    readCookie.mockReturnValue({ value });
    const html = renderToString(await tree());
    const host = document.createElement("div");
    host.innerHTML = html;
    expect(host.querySelector("[data-slot='sidebar']")?.getAttribute("data-state")).toBe(state);
    expect(host.querySelectorAll("[data-slot='sidebar-wrapper']")).toHaveLength(1);
  });
});
