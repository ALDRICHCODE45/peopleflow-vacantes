import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The bell reads the company inbox through server actions; the header tests only need a stable count.
vi.mock("@/features/notifications/actions", () => ({
  getUnreadCountAction: vi.fn(async () => ({ ok: true, data: { unread_count: 4, unread_notifications: 6 } })),
  listNotificationsAction: vi.fn(async () => ({ ok: false, reason: "no_response", reference: {} })),
}));

import { SiteHeader } from "./site-header";
import { SidebarProvider } from "./ui/sidebar";

// Vitest runs from frontend/, so cwd-relative paths keep the assertions stable.
const source = readFileSync(
  join(process.cwd(), "src/components/company-dashboard/site-header.tsx"),
  "utf8",
);

// jsdom implements neither matchMedia nor ResizeObserver; the sidebar trigger
// reads the first through `useIsMobile`, so it is stubbed to the desktop branch.
function stubBrowserApis() {
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      matches: false,
      media: "",
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    })),
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("innerWidth", 1280);
}

function renderHeader() {
  return render(
    <SidebarProvider>
      <SiteHeader />
    </SidebarProvider>,
  );
}

function renderHeaderWith(props: React.ComponentProps<typeof SiteHeader>) {
  return render(
    <SidebarProvider>
      <SiteHeader {...props} />
    </SidebarProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("company dashboard header content", () => {
  beforeEach(stubBrowserApis);

  it("titles the page Dashboard", () => {
    renderHeader();

    const header = document.querySelector("header");
    expect(header).not.toBeNull();
    expect(
      within(header!).getByRole("heading", { level: 1 }),
    ).toHaveTextContent("Dashboard");
  });

  it("drops the GitHub demo action", () => {
    renderHeader();

    const header = document.querySelector("header")!;
    expect(within(header).queryByText(/github/i)).toBeNull();
    expect(within(header).queryAllByRole("link")).toHaveLength(0);
    expect(source).not.toMatch(/github/i);
  });

  it("keeps the sidebar trigger and its separator", () => {
    renderHeader();

    const header = document.querySelector("header")!;
    expect(
      within(header).getByRole("button", { name: /toggle sidebar/i }),
    ).toBeInTheDocument();
    expect(header.querySelector("[data-slot='separator']")).not.toBeNull();
  });

  it("preserves the approved header geometry", () => {
    renderHeader();

    const header = document.querySelector("header")!;
    const container = header.firstElementChild as HTMLElement;

    expect(header.className).toContain("h-(--header-height)");
    expect(header.className).toContain("border-b");
    expect(container.className).toContain("px-4");
    expect(container.className).toContain("lg:px-6");
  });

  it("pins the bar to the top of the card from md instead of scrolling it", async () => {
    renderHeader();
    const header = await waitFor(() => document.querySelector("header") as HTMLElement);
    // From md the bar is pinned to the top of the shell's card (the inset is its containing
    // block, not the content scroller), so the breadcrumb never scrolls with the content.
    expect(header).toHaveClass("md:absolute", "md:inset-x-0", "md:top-0", "md:z-10", "md:rounded-t-3xl", "md:bg-background");
    expect(header.className.split(/\s+/)).not.toContain("absolute");
  });
});

describe("company dashboard header route context", () => {
  beforeEach(stubBrowserApis);

  it("keeps Dashboard as the default title without a breadcrumb", () => {
    renderHeader();

    const header = document.querySelector("header")!;
    const heading = within(header).getByRole("heading", { level: 1 });
    expect(within(header).queryByRole("navigation")).toBeNull();
    expect(heading).toHaveTextContent("Dashboard");
    expect(heading).not.toHaveAttribute("aria-current");
  });

  it("with title={null} keeps only menu, back crumb and theme toggle: no heading and no status", () => {
    renderHeaderWith({ title: null, parent: { label: "Vacantes", href: "/empresa/vacantes" }, status: undefined });

    const header = document.querySelector("header")!;
    expect(within(header).queryByRole("heading")).toBeNull();
    expect(within(header).getByRole("link", { name: "Vacantes" })).toHaveAttribute("href", "/empresa/vacantes");
    expect(within(header).getByRole("button", { name: /toggle sidebar/i })).toBeInTheDocument();
    expect(document.querySelectorAll("[data-pf-theme-toggle]")).toHaveLength(1);
    // Without a title the crumb is the last item: no dangling «/» separator.
    expect(within(header).queryByText("/")).toBeNull();
  });

  it("a missing title still defaults to Dashboard (backward compatible)", () => {
    renderHeaderWith({ title: undefined });

    expect(within(document.querySelector("header")!).getByRole("heading", { level: 1 })).toHaveTextContent("Dashboard");
  });

  it("with heading={false} keeps the title as the current crumb, not as a heading", () => {
    renderHeaderWith({ title: "Base de talento", heading: false });

    const header = document.querySelector("header")!;
    expect(within(header).queryByRole("heading")).toBeNull();
    expect(within(header).getByText("Base de talento")).toHaveAttribute("aria-current", "page");
  });

  it("accepts a route title", () => {
    renderHeaderWith({ title: "Equipo" });

    const header = document.querySelector("header")!;
    expect(within(header).getByRole("heading", { level: 1 })).toHaveTextContent(
      "Equipo",
    );
  });

  it("renders a linked parent crumb with the current label, status and shell", () => {
    renderHeaderWith({
      title: "Ingeniero Backend",
      parent: { label: "Vacantes", href: "/empresa/vacantes" },
      status: <span>Publicada</span>,
    });

    const header = document.querySelector("header")!;
    const nav = within(header).getByRole("navigation", {
      name: "Ruta de navegación",
    });
    // The landmark carries only the linked ancestor...
    expect(within(nav).getByRole("link", { name: "Vacantes" })).toHaveAttribute(
      "href",
      "/empresa/vacantes",
    );
    // ...the current label stays the heading, with status and aria-current.
    const heading = within(header).getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Ingeniero Backend");
    expect(heading).toHaveAttribute("aria-current", "page");
    expect(nav.contains(heading)).toBe(false);
    expect(within(header).getByText("Publicada")).toBeVisible();
    // One heading and one shell control set: the crumb adds no second frame.
    expect(within(header).getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      within(header).getAllByRole("button", { name: /toggle sidebar/i }),
    ).toHaveLength(1);
    expect(document.querySelectorAll("[data-pf-theme-toggle]")).toHaveLength(1);
    expect(header.querySelector("[data-slot='separator']")).not.toBeNull();
    // The parent crumb is a Next link, not a raw anchor.
    expect(source).toContain('import Link from "next/link"');
  });

  it("keeps the default title when only partial context is supplied", () => {
    renderHeaderWith({
      parent: { label: "Vacantes", href: "/empresa/vacantes" },
      status: <span>Borrador</span>,
    });

    const header = document.querySelector("header")!;
    expect(within(header).getByRole("heading", { level: 1 })).toHaveTextContent(
      "Dashboard",
    );
    expect(within(header).getByText("Borrador")).toBeVisible();
  });
});

describe("company dashboard header phone breadcrumb", () => {
  beforeEach(stubBrowserApis);

  const longTitle = "Contador(a) Senior de Cuentas por Pagar Corporativas";

  function renderLong() {
    renderHeaderWith({
      title: longTitle,
      parent: { label: "Vacantes", href: "/empresa/vacantes" },
    });
    return document.querySelector("header")!;
  }

  it("turns the parent crumb into a compact 40x40 back link named after the parent", () => {
    const header = renderLong();
    const link = within(header).getByRole("link", { name: "Vacantes" });

    expect(link).toHaveAttribute("href", "/empresa/vacantes");
    // Back arrow only below `sm`; the label stays in the accessible name.
    const icon = link.querySelector("svg");
    expect(icon).not.toBeNull();
    expect(icon).toHaveAttribute("aria-hidden", "true");
    expect(icon!.getAttribute("class")).toContain("sm:hidden");
    expect(link.className).toContain("max-sm:min-h-10");
    expect(link.className).toContain("max-sm:min-w-10");
    // A long title must not squeeze the crumb under 40px and cover the back link (browser check D1).
    expect(within(header).getByRole("navigation", { name: "Ruta de navegación" }).className).toContain("max-sm:shrink-0");
    expect(link.querySelector("span")!.className).toContain("max-sm:sr-only");
  });

  it("hides the slash separator at phone width", () => {
    const header = renderLong();
    const separator = within(header).getByText("/");

    expect(separator).toHaveAttribute("aria-hidden", "true");
    expect(separator.className).toContain("max-sm:hidden");
  });

  it("lets a long title wrap to two lines and exposes it in full", () => {
    const header = renderLong();
    const heading = within(header).getByRole("heading", { level: 1 });

    for (const token of [
      "max-sm:line-clamp-2",
      "max-sm:whitespace-normal",
      "max-sm:text-sm",
      "max-sm:leading-tight",
      "max-sm:min-w-0",
    ]) {
      expect(heading.className).toContain(token);
    }
    expect(heading).toHaveAttribute("title", longTitle);
    expect(heading).toHaveTextContent(longTitle);
  });

  it("keeps the desktop crumb classes and the theme toggle reachable", () => {
    const header = renderLong();
    const link = within(header).getByRole("link", { name: "Vacantes" });
    const heading = within(header).getByRole("heading", { level: 1 });

    for (const token of ["truncate", "rounded-sm", "text-sm", "text-muted-foreground"]) {
      expect(link.className.split(" ")).toContain(token);
    }
    for (const token of ["truncate", "text-base", "font-medium"]) {
      expect(heading.className.split(" ")).toContain(token);
    }
    expect(within(header).getByText("/").className.split(" ")).toContain(
      "text-muted-foreground",
    );
    expect(document.querySelectorAll("[data-pf-theme-toggle]")).toHaveLength(1);
  });
});

describe("company dashboard header notification bell", () => {
  beforeEach(stubBrowserApis);

  it("mounts one bell in the header with the unread count, opening a dialog", async () => {
    renderHeader();

    const header = document.querySelector("header")!;
    const bell = await within(header).findByRole("button", { name: "Notificaciones, 4 sin leer" });
    expect(within(header).getAllByRole("button", { name: /^Notificaciones/ })).toHaveLength(1);
    expect(bell).toHaveAttribute("aria-haspopup", "dialog");
    expect(bell).toHaveAttribute("aria-expanded", "false");
    expect(bell).toHaveTextContent("4");
  });

  it("uses the shared 40x40 header icon target, reachable at every breakpoint", async () => {
    renderHeader();

    const bell = await screen.findByRole("button", { name: /^Notificaciones/ });
    expect(bell.className).toMatch(/(^|\s)size-10(\s|$)/);
    expect(bell.className).not.toMatch(/(^|\s)hidden(\s|$)/);
    expect(bell.className).not.toContain("sm:hidden");
  });

  it("keeps the bell when the route drops the heading", async () => {
    renderHeaderWith({ title: null, parent: { label: "Vacantes", href: "/empresa/vacantes" } });

    expect(await screen.findByRole("button", { name: /^Notificaciones/ })).toBeInTheDocument();
  });
});

describe("company dashboard header theme control", () => {
  beforeEach(stubBrowserApis);

  afterEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.classList.remove("dark");
    for (const node of document.querySelectorAll("[data-pf-theme-suppression]")) {
      node.remove();
    }
  });

  it("keeps exactly one theme control inside the header", () => {
    renderHeader();

    const controls = document.querySelectorAll("[data-pf-theme-toggle]");
    expect(controls).toHaveLength(1);

    const header = document.querySelector("header")!;
    expect(header.contains(controls[0])).toBe(true);
    expect(
      within(header).getByRole("button", { name: "Cambiar tema" }),
    ).toBe(controls[0]);
  });

  it("keeps the control last in the top-right group, after the notification bell", async () => {
    renderHeader();

    const toggle = screen.getByRole("button", { name: "Cambiar tema" });
    const bell = await screen.findByRole("button", { name: "Notificaciones, 4 sin leer" });
    const group = toggle.parentElement;

    expect(group).not.toBeNull();
    expect(group!.className).toContain("ml-auto");
    expect(group!.className).toContain("items-center");
    expect(Array.from(group!.children)).toEqual([bell, toggle]);
  });

  it("keeps both header icon controls on the shared 40x40 target", () => {
    renderHeader();

    const toggle = screen.getByRole("button", { name: "Cambiar tema" });
    expect(toggle.className).toMatch(/(^|\s)size-10(\s|$)/);
    expect(toggle.className).not.toContain("size-8");
    expect(toggle.className).not.toMatch(/(^|\s)hidden(\s|$)/);
    expect(toggle.className).not.toContain("sm:hidden");

    const trigger = screen.getByRole("button", { name: /toggle sidebar/i });
    expect(trigger.className).toMatch(/(^|\s)size-10(\s|$)/);
    expect(trigger.className).not.toContain("size-7");
    // The ghost variant and the caller's offset survive the explicit target.
    expect(trigger.className).toContain("hover:bg-muted");
    expect(trigger.className).toContain("-ml-1");
  });

  it("drives the existing theme mechanism on click", async () => {
    const user = userEvent.setup();
    renderHeader();

    await user.click(screen.getByRole("button", { name: "Cambiar tema" }));

    expect(localStorage.getItem("pf-theme")).toBe("dark");
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
    expect(document.documentElement).toHaveClass("dark");
  });
});
