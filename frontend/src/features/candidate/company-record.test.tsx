// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ProfileLinks, ProfileSummary, StudyList, studyYears } from "./company-record";
import type { Education } from "./model";

afterEach(cleanup);
const study = (over: Partial<Education> = {}): Education => ({ level: "bachelor", institution: null, field: null, status: "completed", start_year: null, end_year: null, ...over });

it.each([
  [{ start_year: 2015, end_year: 2019 }, "2015 – 2019"], [{ start_year: 2019, end_year: 2019 }, "2019"], [{ start_year: 2021, status: "in_progress" as const }, "Desde 2021"],
  [{ start_year: 2015 }, "2015"], [{ end_year: 2019 }, "2019"], [{}, null],
])("says the years of %o", (over, years) => expect(studyYears(study(over))).toBe(years));

it("tells the studies that say more than their level", () => {
  render(<StudyList studies={[study(), study({ field: "Ingeniería Industrial", institution: "UANL", start_year: 2015, end_year: 2019 }), study({ institution: "Tec de Monterrey" })]} />);
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  expect(screen.getByText("Ingeniería Industrial")).toBeInTheDocument();
  expect(screen.getByText(/^UANL · .* · Concluido · 2015 – 2019$/)).toBeInTheDocument();
});

it("keeps the paragraphs of the summary and never reads it as HTML", () => {
  const { container } = render(<ProfileSummary>{"Línea 1\n<b>no</b>"}</ProfileSummary>);
  expect(container.querySelector("b")).toBeNull();
  expect(screen.getByText(/Línea 1/).textContent).toBe("Línea 1\n<b>no</b>");
  cleanup();
  expect(render(<ProfileSummary>{"  "}</ProfileSummary>).container).toBeEmptyDOMElement();
});

it("links only to web addresses", () => {
  render(<ProfileLinks linkedin="javascript:alert(1)" portfolio="https://ana.mx" />);
  expect(screen.getAllByRole("link")).toHaveLength(1);
  expect(screen.getByRole("link", { name: "Portafolio" })).toHaveAttribute("href", "https://ana.mx");
});
