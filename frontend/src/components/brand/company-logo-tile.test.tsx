import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CompanyLogoTile, companyLogoInitials } from "./company-logo-tile";

// Base UI preloads the image with `new Image()`; jsdom never loads it, so each test drives load/error by hand.
let images: HTMLImageElement[] = [];
beforeEach(() => {
  images = [];
  vi.stubGlobal("Image", class { constructor() { const image = document.createElement("img"); images.push(image); return image; } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const LOGO = "https://app.example.test/media/sitios/aaaaaaaa-1234-4123-8123-123456789abc";

it("shows the whole logo (contain, never cropped) on a light plate, named after the company", () => {
  render(<CompanyLogoTile name="Grupo Altavista" logoUrl={LOGO} />);
  act(() => { fireEvent.load(images[0]); });
  const image = screen.getByRole("img", { name: "Logo de Grupo Altavista" });
  expect(image).toHaveAttribute("src", LOGO);
  expect(image).toHaveClass("object-contain", "bg-white");
  expect(image).not.toHaveClass("object-cover");
  // The plate stays light in dark mode on purpose: transparent logos with dark ink must stay legible.
  expect(image.className).not.toMatch(/dark:bg-/);
});

it("shows the initials while there is no logo and when the image fails", () => {
  const { container, rerender } = render(<CompanyLogoTile name="Grupo Altavista" logoUrl={null} />);
  expect(screen.queryByRole("img")).toBeNull();
  expect(container.querySelector('[data-slot="avatar-fallback"]')).toHaveTextContent("GA");
  rerender(<CompanyLogoTile name="Grupo Altavista" logoUrl={LOGO} />);
  act(() => { fireEvent.error(images[0]); });
  expect(screen.queryByRole("img")).toBeNull();
  expect(container.querySelector('[data-slot="avatar-fallback"]')).toHaveTextContent("GA");
});

it("is a square tile with one size per place: list, card, header, row and detail", () => {
  const sizes = { mini: "size-7", header: "size-10", list: "size-12", card: "size-12", row: "size-16", detail: "size-16" } as const;
  for (const [size, className] of Object.entries(sizes)) {
    const { container, unmount } = render(<CompanyLogoTile name="Acme" logoUrl={null} size={size as keyof typeof sizes} />);
    const tile = container.querySelector("[data-company-logo-tile]")!;
    expect(tile).toHaveAttribute("data-size", size);
    expect(tile).toHaveClass(className);
    expect(tile.className).not.toMatch(/rounded-full/);
    unmount();
  }
});

it("can be decorative next to a visible company name, with a custom alt or custom initials", () => {
  const { container, rerender } = render(<CompanyLogoTile name="Acme" logoUrl={LOGO} decorative initials="Ac" />);
  act(() => { fireEvent.load(images[0]); });
  expect(container.querySelector("[data-company-logo-tile]")).toHaveAttribute("aria-hidden", "true");
  expect(container.querySelector("img")).toHaveAttribute("alt", "");
  rerender(<CompanyLogoTile name="Acme" logoUrl={null} decorative initials="Ac" />);
  expect(container.querySelector('[data-slot="avatar-fallback"]')).toHaveTextContent("Ac");
  rerender(<CompanyLogoTile name="Acme" logoUrl={LOGO} alt="Logo actual de Acme" />);
  act(() => { fireEvent.load(images.at(-1)!); });
  expect(screen.getByRole("img", { name: "Logo actual de Acme" })).toBeInTheDocument();
});

it("passes loading hints to the image and its preload", () => {
  const { container } = render(<CompanyLogoTile name="Acme" logoUrl={LOGO} decorative loading="lazy" referrerPolicy="no-referrer" />);
  expect(images[0].referrerPolicy).toBe("no-referrer");
  act(() => { fireEvent.load(images[0]); });
  const image = container.querySelector("img")!;
  expect(image).toHaveAttribute("loading", "lazy");
  expect(image).toHaveAttribute("referrerpolicy", "no-referrer");
});

describe("shape=\"auto\" (wordmark): the logo at its natural aspect, fixed height, up to 3:1", () => {
  // jsdom never decodes images: the rendered <img> reports the natural size the test sets.
  function natural(width: number, height: number) {
    vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(width);
    vi.spyOn(HTMLImageElement.prototype, "naturalHeight", "get").mockReturnValue(height);
  }
  afterEach(() => { vi.restoreAllMocks(); });
  const tileOf = (container: HTMLElement) => container.querySelector<HTMLElement>("[data-company-logo-tile]")!;

  it.each([
    ["wide 800 × 200 (4:1) is capped at 3:1", 800, 200, "3"],
    ["2:1 keeps its aspect", 600, 300, "2"],
    ["square stays square", 256, 256, "1"],
    ["tall is never narrower than square", 200, 400, "1"],
  ])("%s", (_label, width, height, ratio) => {
    natural(width, height);
    const { container } = render(<CompanyLogoTile name="Andamios del Norte" logoUrl={LOGO} size="header" shape="auto" />);
    act(() => { fireEvent.load(images[0]); });
    const tile = tileOf(container);
    expect(tile).toHaveAttribute("data-shape", "auto");
    // Height fixed by the size, width from the aspect ratio (never a fixed square side).
    expect(tile).toHaveClass("h-10", "min-w-10");
    expect(tile).not.toHaveClass("size-10");
    expect(tile.style.aspectRatio).toBe(ratio);
    const image = screen.getByRole("img", { name: "Logo de Andamios del Norte" });
    // Contained on the light plate, never cropped.
    expect(image).toHaveClass("object-contain", "bg-white");
    expect(image).not.toHaveClass("object-cover");
  });

  it("is a square with the initials until the logo loads, and when it fails", () => {
    natural(800, 200);
    const { container } = render(<CompanyLogoTile name="Andamios del Norte" logoUrl={LOGO} size="row" shape="auto" />);
    expect(tileOf(container).style.aspectRatio).toBe("1");
    expect(container.querySelector('[data-slot="avatar-fallback"]')).toHaveTextContent("AD");
    act(() => { fireEvent.error(images[0]); });
    expect(tileOf(container).style.aspectRatio).toBe("1");
    expect(tileOf(container)).toHaveClass("h-16", "min-w-16");
  });

  it("measures again when the logo changes", () => {
    natural(800, 200);
    const { container, rerender } = render(<CompanyLogoTile name="Acme" logoUrl={LOGO} size="list" shape="auto" />);
    act(() => { fireEvent.load(images[0]); });
    expect(tileOf(container).style.aspectRatio).toBe("3");
    natural(300, 300);
    rerender(<CompanyLogoTile name="Acme" logoUrl={`${LOGO}?v=2`} size="list" shape="auto" />);
    expect(tileOf(container).style.aspectRatio).toBe("1");
    act(() => { fireEvent.load(images.at(-1)!); });
    expect(tileOf(container).style.aspectRatio).toBe("1");
  });

  it("the default shape stays the square tile for avatars (vacancy cards and lists)", () => {
    natural(800, 200);
    const { container } = render(<CompanyLogoTile name="Acme" logoUrl={LOGO} size="card" />);
    act(() => { fireEvent.load(images[0]); });
    expect(tileOf(container)).toHaveAttribute("data-shape", "square");
    expect(tileOf(container)).toHaveClass("size-12");
    expect(tileOf(container).style.aspectRatio).toBe("");
  });
});

it("derives one or two initials from the first two words", () => {
  expect(companyLogoInitials("Grupo Altavista Norte")).toBe("GA");
  expect(companyLogoInitials("  ácme ")).toBe("Á");
  expect(companyLogoInitials("")).toBe("");
});
