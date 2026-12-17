import { describe, expect, it } from "vitest";
import { candidateNextFromSearchParams, employerReturnPath, firstParam, isInvitationReturn, safeEmployerReturnPath, withCallback, withReturnPath } from "./return-path";

const token = "q3Jv8tR0wXbN5eLk2sYp9uHf7aCd1gMz4iOq6TnVrWo";
const invitation = `/empresa/invitacion/${token}`;
const UNSAFE = [
  "https://evil.example/empresa", "//evil.example/empresa", "/candidato/perfil", "/empresa/../api/x", "/empresa\\evil",
  "empresa/equipo", "http://localhost:3000/empresa/login", "/empresa/login", "/empresa/login/",
  `${invitation}?next=https://evil.example`, `${invitation}#x`, "/empresa/invitacion/a b", "javascript:alert(1)", "",
];

describe("employer return path (S6f)", () => {
  it("keeps a same-site invitation path and other employer pages", () => {
    expect(safeEmployerReturnPath(invitation)).toBe(invitation);
    expect(safeEmployerReturnPath("/empresa/equipo")).toBe("/empresa/equipo");
    expect(employerReturnPath(invitation)).toBe(invitation);
  });

  it.each(UNSAFE)("drops the unsafe, external or query-bearing value %j", value => {
    expect(safeEmployerReturnPath(value)).toBeNull();
    expect(employerReturnPath(value)).toBe("/empresa/dashboard");
  });

  it("drops anything that is not a string", () => {
    expect(safeEmployerReturnPath(null)).toBeNull();
    expect(safeEmployerReturnPath(undefined)).toBeNull();
    expect(safeEmployerReturnPath(["/empresa/equipo"])).toBeNull();
    expect(employerReturnPath(null)).toBe("/empresa/dashboard");
  });

  it("reads one search parameter, never a repeated one", () => {
    expect(firstParam(invitation)).toBe(invitation);
    expect(firstParam([invitation, "/empresa/equipo"])).toBeNull();
    expect(firstParam(undefined)).toBeNull();
  });

  it("recognises only an invitation return", () => {
    expect(isInvitationReturn(invitation)).toBe(true);
    expect(isInvitationReturn("/empresa/equipo")).toBe(false);
    expect(isInvitationReturn("/empresa/invitacion")).toBe(false);
    expect(isInvitationReturn(undefined)).toBe(false);
  });

  it("appends only a safe callback, encoded", () => {
    expect(withCallback("/empresa/login", invitation)).toBe(`/empresa/login?callbackUrl=${encodeURIComponent(invitation)}`);
    expect(withCallback("/empresa/login", undefined)).toBe("/empresa/login");
    expect(withCallback("/empresa/login", null)).toBe("/empresa/login");
    expect(withCallback("/empresa/login", "https://evil.example/empresa")).toBe("/empresa/login");
  });
});

const JOB = "0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d8e";
const APPLY = `/vacantes/${JOB}/postular`;
/** Apply gate (S5): open redirects, the auth API, login loops and the other audience never ride along. */
const UNSAFE_CANDIDATE = [
  "https://evil.example/vacantes", "//evil.example", "/\\evil.example", "/%2F%2Fevil.example", "/%252F%252Fevil.example",
  "javascript:alert(1)", "/api/auth/signout", "/vacantes/../api/auth/signout", "/candidato/login?next=/vacantes",
  "/candidato/ingresar", "/candidato/registro", "/candidato/verificar?next=/x", "/candidato/recuperar", "/candidato/%6cogin",
  "vacantes", " /vacantes", "/vacantes\n", "",
];

describe("candidate return path (S5: a parallel path, the employer one unchanged)", () => {
  it("carries a safe candidate next as `?next=` on every candidate auth route", () => {
    for (const path of ["/candidato/login", "/candidato/registro", "/candidato/verificar", "/candidato/recuperar"]) {
      expect(withReturnPath("candidate", path, APPLY)).toBe(`${path}?next=${encodeURIComponent(APPLY)}`);
    }
    expect(withReturnPath("candidate", "/candidato/login", `${APPLY}?origen=sitio`)).toBe(`/candidato/login?next=${encodeURIComponent(`${APPLY}?origen=sitio`)}`);
  });

  it.each(UNSAFE_CANDIDATE)("drops the unsafe candidate next %j", value => {
    expect(withReturnPath("candidate", "/candidato/login", value)).toBe("/candidato/login");
  });

  it("keeps the employer route exactly as withCallback (callbackUrl, employer validator)", () => {
    expect(withReturnPath("employer", "/empresa/login", invitation)).toBe(withCallback("/empresa/login", invitation));
    expect(withReturnPath("employer", "/empresa/login", undefined)).toBe("/empresa/login");
  });

  it("never loosens the employer validator for a candidate path", () => {
    expect(safeEmployerReturnPath(APPLY)).toBeNull();
    expect(withCallback("/empresa/login", APPLY)).toBe("/empresa/login");
    expect(withReturnPath("employer", "/empresa/registro", APPLY)).toBe("/empresa/registro");
  });

  it("reads one validated candidate next from the page's search params", async () => {
    expect(await candidateNextFromSearchParams(Promise.resolve({ next: APPLY }))).toBe(APPLY);
    expect(await candidateNextFromSearchParams(Promise.resolve({ next: [APPLY, "/vacantes"] }))).toBeUndefined();
    expect(await candidateNextFromSearchParams(Promise.resolve({ next: "//evil.example" }))).toBeUndefined();
    expect(await candidateNextFromSearchParams(Promise.resolve({ callbackUrl: APPLY }))).toBeUndefined();
    expect(await candidateNextFromSearchParams(undefined)).toBeUndefined();
  });
});
