import { describe, expect, it } from "vitest";
import { DEV_MARKETING_SITE_URL, MARKETING_SITE_URL, resolveMarketingSiteUrl } from "./marketing-site";

describe("marketing site URL (NEXT_PUBLIC_MARKETING_SITE_URL)", () => {
  it("uses the configured https origin, as the site root", () => {
    expect(resolveMarketingSiteUrl("https://staging.peopleflow.tech", "production")).toBe("https://staging.peopleflow.tech/");
    expect(resolveMarketingSiteUrl(" https://staging.peopleflow.tech/ ", "production")).toBe("https://staging.peopleflow.tech/");
  });

  it("defaults to the local Astro dev server outside production", () => {
    expect(DEV_MARKETING_SITE_URL).toBe("http://localhost:4321/");
    expect(resolveMarketingSiteUrl(undefined, "development")).toBe(DEV_MARKETING_SITE_URL);
    expect(resolveMarketingSiteUrl("", "test")).toBe(DEV_MARKETING_SITE_URL);
    expect(MARKETING_SITE_URL).toBe(DEV_MARKETING_SITE_URL);
  });

  it("accepts a loopback http origin outside production only", () => {
    expect(resolveMarketingSiteUrl("http://127.0.0.1:4321", "development")).toBe("http://127.0.0.1:4321/");
    expect(resolveMarketingSiteUrl("http://127.0.0.1:4321", "production")).toBe("/");
  });

  it.each([
    "staging.peopleflow.tech",
    "javascript:alert(1)",
    "ftp://staging.peopleflow.tech",
    "http://staging.peopleflow.tech",
    "https://user:pass@staging.peopleflow.tech",
    "https://staging.peopleflow.tech/candidatos",
    "https://staging.peopleflow.tech/?x=1",
    "https://staging.peopleflow.tech/#top",
    "//staging.peopleflow.tech",
  ])("refuses %s: production falls back to the app root, never a broken or foreign-scheme link", (value) => {
    expect(resolveMarketingSiteUrl(value, "production")).toBe("/");
    expect(resolveMarketingSiteUrl(value, "development")).toBe(DEV_MARKETING_SITE_URL);
  });

  it("falls back to the app root in a production build without the variable", () => {
    expect(resolveMarketingSiteUrl(undefined, "production")).toBe("/");
  });
});
