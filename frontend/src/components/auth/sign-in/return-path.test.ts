import { describe, expect, it } from "vitest";
import { employerReturnPath, firstParam, isInvitationReturn, safeEmployerReturnPath, withCallback } from "./return-path";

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
