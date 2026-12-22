import { describe, expect, it } from "vitest";

import { DEFAULT_SECTION_STYLE, HERO_BUTTON_DEFAULTS } from "../model";
import { publishedFixture } from "./fixtures.test-support";
import { publicSiteSchema, publicSiteSchemaV2 } from "./schema";

const logoId = "0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d95";

describe("public site read schema v2", () => {
  it("reads a published legacy document and normalizes the slice A keys", () => {
    const parsed = publicSiteSchemaV2.parse(publishedFixture());
    for (const block of parsed.site.blocks) expect(block.style).toEqual(DEFAULT_SECTION_STYLE);
    const hero = parsed.site.blocks[0];
    expect(hero.type === "hero" && hero.content).toMatchObject({ title: "Trabaja con Nexo", images: [], ...HERO_BUTTON_DEFAULTS, eyebrow: null });
    expect(parsed).not.toHaveProperty("site.slug");
  });
  it("reads new section types, variants and logo media", () => {
    const fixture = publishedFixture();
    const site = structuredClone(fixture.site) as unknown as { blocks: Record<string, unknown>[] };
    site.blocks.push({ id: crypto.randomUUID(), type: "logos", variant: "strip", hidden: false, content: { title: null, items: [{ name: "ESR", image: { media_id: logoId }, caption: null }] }, style: { ...DEFAULT_SECTION_STYLE, background: "tint" } });
    site.blocks[0] = { ...site.blocks[0], variant: "photo_jobs" };
    const parsed = publicSiteSchemaV2.parse({ ...fixture, site, media: [...fixture.media, { id: logoId, kind: "logo", url: `/v2/company-sites/media/${logoId}`, width: 64, height: 64 }] });
    expect(parsed.site.blocks.map(block => block.type)).toEqual(["hero", "jobs", "logos"]);
    expect(parsed.site.blocks[2].style.background).toBe("tint");
    expect(publicSiteSchema.safeParse({ ...fixture, site }).success).toBe(false);
  });
  it("rejects invalid v2 documents as an invalid published site", () => {
    const fixture = publishedFixture();
    const site = structuredClone(fixture.site) as unknown as { blocks: Record<string, unknown>[] };
    // An overlay only exists over an image background (a missing image is a publish issue, not a read error).
    site.blocks[1] = { ...site.blocks[1], style: { ...DEFAULT_SECTION_STYLE, overlay: "soft" } };
    const parsed = publicSiteSchemaV2.safeParse({ ...fixture, site });
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(parsed.error.issues.map(issue => issue.path)).toContainEqual(["site"]);
  });
  it("the legacy public schema output is unchanged", () => {
    const parsed = publicSiteSchema.parse(publishedFixture());
    expect(parsed.site.blocks[0]).not.toHaveProperty("style");
    expect(Object.keys(parsed.site.blocks[0].content)).toEqual(["title", "subtitle", "cover"]);
  });
  it("reads areas blocks with and without the manual source (L6: before any document has them)", () => {
    const fixture = publishedFixture();
    const site = structuredClone(fixture.site) as unknown as { blocks: Record<string, unknown>[] };
    const areas = (content: Record<string, unknown>) => ({ id: crypto.randomUUID(), type: "areas", variant: "icon_cards", hidden: false, content: { title: "Áreas", intro: null, overrides: [], ...content }, style: DEFAULT_SECTION_STYLE });
    site.blocks.push(areas({}), areas({ source: null }), areas({ source: "vacancies", items: [] }), areas({ source: "manual", items: [{ key: "product", description: "Definimos qué construimos", icon: "rocket", photo: null }] }));
    const parsed = publicSiteSchemaV2.parse({ ...fixture, site });
    const contents = parsed.site.blocks.slice(2).map(block => block.content);
    expect(contents[0]).not.toHaveProperty("source");
    expect(contents[1]).toHaveProperty("source", null);
    expect(contents[3]).toMatchObject({ source: "manual", items: [{ key: "product", description: "Definimos qué construimos", icon: "rocket", photo: null }] });
  });
});

describe("public company logo", () => {
  it("a removed logo (logo_url: null) or an absent one keeps the published site readable", () => {
    const fixture = publishedFixture();
    expect(publicSiteSchemaV2.parse({ ...fixture, company: { ...fixture.company, logo_url: null } }).company.logo_url).toBeNull();
    expect(publicSiteSchema.parse({ ...fixture, company: { ...fixture.company, logo_url: null } }).company.logo_url).toBeNull();
    const { logo_url: _absent, ...company } = fixture.company; void _absent;
    expect(publicSiteSchemaV2.parse({ ...fixture, company }).company.logo_url).toBeNull();
  });
});
