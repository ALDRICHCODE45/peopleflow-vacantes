import { describe, expect, it } from "vitest";
import {
  DEV_TALENT_PANEL_URL, DEV_TALENT_UPLOAD_URL, TALENT_PANEL_URL, TALENT_UPLOAD_URL, resolveTalentUrl,
} from "./talent-site";

const FALLBACK = "https://staging.peopleflow.tech/talento";

describe("Talento PeopleFlow URLs (NEXT_PUBLIC_TALENT_UPLOAD_URL, NEXT_PUBLIC_TALENT_PANEL_URL)", () => {
  it("keeps a configured https page URL verbatim (path and trailing slash included)", () => {
    expect(resolveTalentUrl("https://talento.peopleflow.tech/sube-tu-cv/", "production", DEV_TALENT_UPLOAD_URL, FALLBACK)).toBe("https://talento.peopleflow.tech/sube-tu-cv/");
    expect(resolveTalentUrl(" https://talento.peopleflow.tech/panel/ ", "production", DEV_TALENT_PANEL_URL, FALLBACK)).toBe("https://talento.peopleflow.tech/panel/");
  });

  it("defaults to the staging Talento pages outside production (same map as the marketing site's dev config)", () => {
    expect(DEV_TALENT_UPLOAD_URL).toBe("https://talento.staging.peopleflow.tech/sube-tu-cv/");
    expect(DEV_TALENT_PANEL_URL).toBe("https://talento.staging.peopleflow.tech/panel/");
    expect(resolveTalentUrl(undefined, "development", DEV_TALENT_UPLOAD_URL, FALLBACK)).toBe(DEV_TALENT_UPLOAD_URL);
    expect(TALENT_UPLOAD_URL).toBe(DEV_TALENT_UPLOAD_URL);
    expect(TALENT_PANEL_URL).toBe(DEV_TALENT_PANEL_URL);
  });

  it("accepts a loopback http URL outside production only", () => {
    expect(resolveTalentUrl("http://127.0.0.1:4500/sube-tu-cv/", "development", DEV_TALENT_UPLOAD_URL, FALLBACK)).toBe("http://127.0.0.1:4500/sube-tu-cv/");
    expect(resolveTalentUrl("http://127.0.0.1:4500/sube-tu-cv/", "production", DEV_TALENT_UPLOAD_URL, FALLBACK)).toBe(FALLBACK);
  });

  it.each([
    "talento.peopleflow.tech/sube-tu-cv/",
    "javascript:alert(1)",
    "ftp://talento.peopleflow.tech/",
    "http://talento.peopleflow.tech/sube-tu-cv/",
    "https://user:pass@talento.peopleflow.tech/sube-tu-cv/",
    "//talento.peopleflow.tech/sube-tu-cv/",
  ])("refuses %s: production falls back to a working page, never a broken or foreign-scheme link", (value) => {
    expect(resolveTalentUrl(value, "production", DEV_TALENT_UPLOAD_URL, FALLBACK)).toBe(FALLBACK);
    expect(resolveTalentUrl(value, "development", DEV_TALENT_UPLOAD_URL, FALLBACK)).toBe(DEV_TALENT_UPLOAD_URL);
  });

  it("falls back in a production build without the variable", () => {
    expect(resolveTalentUrl(undefined, "production", DEV_TALENT_UPLOAD_URL, FALLBACK)).toBe(FALLBACK);
    expect(resolveTalentUrl("  ", "production", DEV_TALENT_UPLOAD_URL, FALLBACK)).toBe(FALLBACK);
  });
});
