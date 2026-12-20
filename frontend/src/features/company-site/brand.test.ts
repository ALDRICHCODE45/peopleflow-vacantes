import { describe, expect, it } from "vitest";
import { FONT_PAIRS } from "./brand";

describe("FONT_PAIRS", () => {
  // The «Clásica» pair and the «Editorial» body render with the app face (var(--font-sans), Geist), so the
  // editor names it as Geist, never the former Inter.
  it("names the app face as Geist wherever a pair uses it", () => {
    expect(FONT_PAIRS.classic).toMatchObject({ heading: "Geist", body: "Geist" });
    expect(FONT_PAIRS.editorial).toMatchObject({ heading: "Fraunces", body: "Geist" });
    expect(JSON.stringify(FONT_PAIRS)).not.toContain("Inter");
  });
});
