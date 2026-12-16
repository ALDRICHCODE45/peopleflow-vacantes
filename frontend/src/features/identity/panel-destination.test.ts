import { describe, expect, it } from "vitest";
import { panelPathForRole } from "./panel-destination";

describe("panelPathForRole", () => {
  it("sends a candidate to the candidate dashboard", () => {
    expect(panelPathForRole("candidate")).toBe("/candidato/dashboard");
  });

  it("sends a recruiter to the employer dashboard, whose guards route onboarding and stakeholders", () => {
    expect(panelPathForRole("recruiter")).toBe("/empresa/dashboard");
  });

  it("sends no role (visitor, account without a role, or an unreadable /v2/me) to the employer login", () => {
    expect(panelPathForRole(null)).toBe("/empresa/login");
  });
});
