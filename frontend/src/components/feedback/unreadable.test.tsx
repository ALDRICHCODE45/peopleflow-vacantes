import { expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { UnreadableNotice } from "./unreadable";

it.each([
  [1, "board", "Falta 1 candidato en este tablero: no pudimos leer sus datos. Sigue en la vacante, sin cambios."],
  [2, "board", "Faltan 2 candidatos en este tablero: no pudimos leer sus datos. Siguen en la vacante, sin cambios."],
  [1, "talent", "Falta 1 candidato en esta lista: no pudimos leer sus datos. Sigue en tu base de talento."],
  [3, "talent", "Faltan 3 candidatos en esta lista: no pudimos leer sus datos. Siguen en tu base de talento."],
  [1, "inbox", "Falta 1 asunto en esta lista: no pudimos leerlo. Búscalo en el tablero de su vacante."],
  [2, "inbox", "Faltan 2 asuntos en esta lista: no pudimos leerlos. Búscalos en el tablero de su vacante."],
  [1, "processes", "Falta 1 proceso en esta lista: no pudimos leer sus datos."],
  [2, "processes", "Faltan 2 procesos en esta lista: no pudimos leer sus datos."],
] as const)("says how many are missing: %d %s", (count, list, expected) => {
  render(<UnreadableNotice id="test" count={count} list={list} />);
  expect(screen.getByText(expected)).toBeInTheDocument();
});

it.each([0, undefined])("says nothing when everybody is there (%s)", count => {
  expect(render(<UnreadableNotice id="test" count={count} list="board" />).container).toBeEmptyDOMElement();
});
