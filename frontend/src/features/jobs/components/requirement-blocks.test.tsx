import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { requirementBlocks } from "./requirement-blocks";
import { RequirementsText } from "./requirements-text";

afterEach(cleanup);
const list = (...items: string[]) => ({ kind: "list", items });
const text = (value: string) => ({ kind: "text", text: value });

describe("requirementBlocks (S6)", () => {
  it.each([
    ["one item per line", "5 años en logística.\nManejo de WMS\r\nInglés B2", [list("5 años en logística.", "Manejo de WMS", "Inglés B2")]],
    ["bullets, even with blank lines between them", "• WMS\n\n- TMS\n* Excel", [list("WMS", "TMS", "Excel")]],
    ["an introduction before the items", "Necesitas:\nWMS\nTMS", [text("Necesitas:"), list("WMS", "TMS")]],
    ["an introduction before bullets", "Buscamos experiencia\n- WMS\n- TMS", [text("Buscamos experiencia"), list("WMS", "TMS")]],
    ["a single sentence", "Experiencia en logística.", [text("Experiencia en logística.")]],
    ["paragraphs apart", "Primer párrafo.\n\nSegundo párrafo.", [text("Primer párrafo."), text("Segundo párrafo.")]],
    ["numbers stay as written", "1. WMS\n2. TMS", [list("1. WMS", "2. TMS")]],
    ["a hyphen inside a word or a negative number is not a bullet", "-5 grados en cámara fría", [text("-5 grados en cámara fría")]],
    ["empty text", " \n ", []],
  ])("%s", (_name, source, expected) => {
    expect(requirementBlocks(source)).toEqual(expected);
  });

  it("keeps long lines and several headings as written, in their lines", () => {
    const prose = `${"Una oración larga de contexto. ".repeat(8).trim()}\nOtra línea.`;
    expect(requirementBlocks(prose)).toEqual([text(prose)]);
    const headings = "Técnicos:\nWMS\nPersonales:\nLiderazgo";
    expect(requirementBlocks(headings)).toEqual([text(headings)]);
  });
});

it("renders items as a list and prose as paragraphs, with every word", () => {
  const { container } = render(<RequirementsText text={"Necesitas:\nWMS\nTMS\n\nCierre."} />);
  expect(within(screen.getByRole("list")).getAllByRole("listitem").map(item => item.textContent)).toEqual(["WMS", "TMS"]);
  expect([...container.querySelectorAll("p")].map(p => p.textContent)).toEqual(["Necesitas:", "Cierre."]);
});
