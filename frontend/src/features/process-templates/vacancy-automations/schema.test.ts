import { describe, expect, it } from "vitest";
import { portalSchema, USUAL_PORTAL, vacancyTemplateSchema, type VacancyAutomation } from "../model";

describe("vacancyTemplateSchema with automations", () => {
  const base = {
    template: { id: "aaaaaaaa-0000-4000-8000-000000000001", version: 1, name: "Test" },
    settings: {
      schema_version: 1,
      columns: {},
      client: { cv: true, requirements: true, days: 7, auto_advance: true, message: null },
      interview: { minutes: 45, mode: "video", message: null },
    },
    can_change: true,
  };

  it("defaults version to 0 and automations to [] when older API omits them", () => {
    const result = vacancyTemplateSchema.parse(base);
    expect(result.version).toBe(0);
    expect(result.automations).toEqual([]);
  });

  it("parses a full automation list", () => {
    const automations: VacancyAutomation[] = [
      { stage_id: "s1", stage_name: "Screening", next_name: "OK", kind: "advance", when: "checklist_done", mode: "auto", to: null, text: null, enabled: true, applies: true },
      { stage_id: "s2", stage_name: "OK", next_name: null, kind: "notice", when: null, mode: null, to: "responsible", text: "Revisa", enabled: true, applies: true },
    ];
    const result = vacancyTemplateSchema.parse({ ...base, version: 3, automations });
    expect(result.version).toBe(3);
    expect(result.automations).toHaveLength(2);
    expect(result.automations[0].kind).toBe("advance");
    expect(result.automations[1].to).toBe("responsible");
  });

  it("drops a single unreadable automation without breaking the rest", () => {
    const automations = [
      { stage_id: "s1", stage_name: "Screening", next_name: "OK", kind: "advance", when: "checklist_done", mode: "auto", to: null, text: null, enabled: true, applies: true },
      { stage_id: "broken", kind: "unknown_kind" },
      { stage_id: "s3", stage_name: "In process", next_name: "Placement", kind: "advance", when: "test_finished", mode: "propose", to: null, text: null, enabled: false, applies: true },
    ];
    const result = vacancyTemplateSchema.parse({ ...base, version: 2, automations });
    expect(result.automations).toHaveLength(2);
    expect(result.automations[0].stage_id).toBe("s1");
    expect(result.automations[1].stage_id).toBe("s3");
  });

  it("parses client_approved with always enabled", () => {
    const automations = [
      { stage_id: "ca", stage_name: "Visto bueno", next_name: "Entrevista", kind: "advance", when: "client_approved", mode: "propose", to: null, text: null, enabled: true, applies: true },
    ];
    const result = vacancyTemplateSchema.parse({ ...base, version: 1, automations });
    expect(result.automations[0].when).toBe("client_approved");
    expect(result.automations[0].enabled).toBe(true);
  });
});

describe("portalSchema and clientSettings.portal", () => {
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

  it("a body without portal parses and stays without it", () => {
    const result = vacancyTemplateSchema.parse(base);
    expect("portal" in result.settings.client).toBe(false);
  });

  it("a body with portal keeps it", () => {
    const result = vacancyTemplateSchema.parse({
      ...base,
      settings: { ...base.settings, client: { ...base.settings.client, portal: USUAL_PORTAL } },
    });
    expect(result.settings.client.portal).toEqual(USUAL_PORTAL);
  });

  it("USUAL_PORTAL matches the documented defaults", () => {
    expect(USUAL_PORTAL).toEqual({ progress: true, people: false, agreements: true, documents: true, times: false });
  });

  it("portalSchema requires all five boolean fields", () => {
    expect(portalSchema.safeParse({ progress: true }).success).toBe(false);
    expect(portalSchema.safeParse(USUAL_PORTAL).success).toBe(true);
  });
});
