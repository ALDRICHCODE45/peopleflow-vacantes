import { afterEach, describe, expect, it } from "vitest";
import { forgetCandidateReturn, rememberCandidateReturn, takeCandidateReturn } from "./pending-return";

const APPLY = "/vacantes/0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d8e/postular";
afterEach(() => window.sessionStorage.clear());

describe("candidate return carried across a logout (S4 inside /postular)", () => {
  it("is read once: the next login no longer finds it", () => {
    rememberCandidateReturn(APPLY);
    expect(takeCandidateReturn()).toBe(APPLY);
    expect(takeCandidateReturn()).toBeNull();
  });

  it("can be dropped when the logout fails", () => {
    rememberCandidateReturn(APPLY);
    forgetCandidateReturn();
    expect(takeCandidateReturn()).toBeNull();
  });

  it.each(["https://evil.example", "//evil.example", "/api/auth/signout", "/candidato/login", "/candidato/registro"])("never stores an unsafe value %j", value => {
    rememberCandidateReturn(value);
    expect(window.sessionStorage.length).toBe(0);
    expect(takeCandidateReturn()).toBeNull();
  });

  it.each(["https://evil.example", "//evil.example", "/%2F%2Fevil.example", "/candidato/ingresar"])("validates again what another script planted: %j", value => {
    window.sessionStorage.setItem("peopleflow.auth.candidateReturn", value);
    expect(takeCandidateReturn()).toBeNull();
    expect(window.sessionStorage.length).toBe(0);
  });
});
