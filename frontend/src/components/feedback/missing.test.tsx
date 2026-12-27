import { expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { Missing, UnreadableNotice, isUnreadable } from "./missing";

it("Missing renders «No disponible»", () => {
  render(<Missing />);
  expect(screen.getByText("No disponible")).toHaveClass("text-muted-foreground");
});

it("isUnreadable checks the array", () => {
  expect(isUnreadable(["profile.seniority", "expected_salary"], "expected_salary")).toBe(true);
  expect(isUnreadable(["profile.seniority"], "expected_salary")).toBe(false);
  expect(isUnreadable(undefined, "expected_salary")).toBe(false);
});

it.each([
  [1, "board", "Falta 1 candidato en este tablero: no pudimos leer sus datos. Sigue en la vacante, sin cambios."],
  [2, "board", "Faltan 2 candidatos en este tablero: no pudimos leer sus datos. Siguen en la vacante, sin cambios."],
  [1, "list", "Falta 1 candidato en esta lista: no pudimos leer sus datos. Sigue en tu base de talento."],
  [3, "list", "Faltan 3 candidatos en esta lista: no pudimos leer sus datos. Siguen en tu base de talento."],
  [1, "inbox", "Falta 1 asunto en esta lista: no pudimos leerlo. Búscalo en el tablero de su vacante."],
  [2, "inbox", "Faltan 2 asuntos en esta lista: no pudimos leerlos. Búscalos en el tablero de su vacante."],
  [1, "participations", "Falta 1 proceso en esta lista: no pudimos leer sus datos."],
  [2, "participations", "Faltan 2 procesos en esta lista: no pudimos leer sus datos."],
] as const)("notice for %d %s says the right thing", (count, context, expected) => {
  render(<UnreadableNotice id="test" count={count} context={context} />);
  expect(screen.getByText(expected)).toBeInTheDocument();
});

it("notice with count 0 renders nothing", () => {
  const { container } = render(<UnreadableNotice id="test" count={0} context="board" />);
  expect(container).toBeEmptyDOMElement();
});
