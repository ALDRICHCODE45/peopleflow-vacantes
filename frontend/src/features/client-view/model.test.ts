import { describe, expect, it } from "vitest";
import { vacancyTemplateSchema } from "@/features/process-templates/model";
import { clientViewSchema } from "./model";

const base = {
  template: null,
  settings: {
    schema_version: 1,
    columns: {},
    client: { cv: true, requirements: true, days: 7, auto_advance: true, message: null },
    interview: { minutes: 45, mode: "video", message: null },
  },
  can_change: true,
};

describe("clientSettingsSchema.portal", () => {
  it("a body without portal parses and stays without it", () => {
    const result = vacancyTemplateSchema.parse(base);
    expect(result.settings.client).not.toHaveProperty("portal");
  });

  it("a body with portal keeps it", () => {
    const result = vacancyTemplateSchema.parse({
      ...base,
      settings: { ...base.settings, client: { ...base.settings.client, portal: { progress: true, people: false, agreements: true, documents: true, times: false } } },
    });
    expect(result.settings.client.portal).toEqual({ progress: true, people: false, agreements: true, documents: true, times: false });
  });
});

describe("clientViewSchema", () => {
  it("parses a full response with contacts and view", () => {
    const result = clientViewSchema.parse({
      contacts: [{ id: "aaaaaaaa-0000-4000-8000-000000000001", full_name: "Ana López", can_decide: true, sees: true, last_seen_at: "2026-12-20T10:00:00Z" }],
      view: { progress: true, people: false, agreements: true, documents: true, times: false },
      version: 3,
      agreements: [],
    });
    expect(result.contacts).toHaveLength(1);
    expect(result.view).toEqual({ progress: true, people: false, agreements: true, documents: true, times: false });
    expect(result.version).toBe(3);
  });

  it("parses with null view (vacancy from before)", () => {
    const result = clientViewSchema.parse({ contacts: [], view: null, version: 1, agreements: [] });
    expect(result.view).toBeNull();
  });

  it("parses a contact with null last_seen_at", () => {
    const result = clientViewSchema.parse({
      contacts: [{ id: "aaaaaaaa-0000-4000-8000-000000000001", full_name: "Carlos", can_decide: false, sees: false, last_seen_at: null }],
      view: null, version: 1, agreements: [],
    });
    expect(result.contacts[0].last_seen_at).toBeNull();
  });
});
