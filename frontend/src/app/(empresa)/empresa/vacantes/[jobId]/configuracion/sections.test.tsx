import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as entrega from "./entrega/page";
import * as evaluacion from "./evaluacion/page";
import * as personas from "./personas/page";
import * as proceso from "./proceso/page";

const { seen, spy } = vi.hoisted(() => {
  const seen = { list: [] as [string, unknown][] };
  return { seen, spy: (name: string) => function Part(props: Record<string, unknown>) { seen.list.push([name, props]); return <div data-testid={name} />; } };
});
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); }, useRouter: () => ({}), usePathname: () => "" }));
vi.mock("@/features/process-templates/vacancy-process/vacancy-process", () => ({ VacancyProcess: spy("process") }));
vi.mock("@/features/employer-vacancies/commitment/module", () => ({ VacancyCommitmentModule: spy("commitment") }));
vi.mock("@/features/employer-vacancies/vacancy-config/checklist-module", () => ({ VacancyChecklistModule: spy("checklist") }));
vi.mock("@/features/psychometrics/profile", () => ({ VacancyPsychometricsModule: spy("test") }));
vi.mock("@/features/vacancy-team/api", () => ({ TeamApi: spy("team") }));
vi.mock("@/features/vacancy-team/prototype", () => ({ TeamPrototype: spy("prototype") }));
vi.mock("@/features/client-view/ui/client-view-module", () => ({ ClientViewModule: spy("client") }));

const jobId = "123e4567-e89b-42d3-a456-426614174000", draftId = jobId, none = Promise.resolve({});
const open = (page: { default: unknown }, id = jobId, searchParams: Promise<Record<string, string>> = none) => (page.default as (props: unknown) => Promise<React.ReactElement>)({ params: Promise.resolve({ jobId: id }), searchParams });
beforeEach(() => { seen.list = []; }); afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

it.each([
  ["Proceso", proceso, [["process", { vacancyId: jobId }]], []],
  ["Entrega y plazas", entrega, [["commitment", { draftId }]], []],
  ["Evaluación", evaluacion, [["checklist", { draftId }], ["test", { draftId }]], ["checklist", "prueba"]],
  ["Personas", personas, [["team", { vacancyId: jobId }], ["client", { draftId }]], ["cliente"]],
] as const)("%s has its parts, in order, with the places that old addresses lead to", async (title, page, parts, places) => {
  render(await open(page)); expect(page.metadata.title).toBe(`${title} · Configuración`); expect(seen.list).toEqual(parts);
  for (const place of places) expect(document.getElementById(place)).not.toBeNull();
  if (places.length > 0) { expect(screen.getByRole("heading", { level: 2, name: title })).toBeVisible(); expect(screen.getByRole("link", { name: "Volver a la configuración" })).toHaveAttribute("href", `/empresa/vacantes/${jobId}/configuracion`); }
});
it.each([proceso, entrega, evaluacion, personas])("an address that is not of a vacancy mounts nothing", async page => {
  for (const id of ["bad", "../nuevo", "", "backend-developer-senior"]) await expect(open(page, id)).rejects.toThrow("NEXT_NOT_FOUND");
  expect(seen.list).toEqual([]);
});
it.each([["production", undefined], ["production", "1"], ["production", "other"], ["development", undefined], ["development", "api"]])("the team is the real one (%s, %s)", async (environment, flag) => {
  vi.stubEnv("NODE_ENV", environment); vi.stubEnv("NEXT_PUBLIC_VACANCY_TEAM_PROTOTYPE", flag); render(await open(personas, jobId, Promise.resolve({ fixture: "shared" }))); expect(seen.list[0]).toEqual(["team", { vacancyId: jobId }]);
});
it("an example of a team is only for whoever asks for it while developing", async () => {
  vi.stubEnv("NODE_ENV", "development"); vi.stubEnv("NEXT_PUBLIC_VACANCY_TEAM_PROTOTYPE", "1");
  render(await open(personas, jobId, Promise.resolve({ fixture: "shared" }))); render(await open(personas, jobId, Promise.resolve({ fixture: "unknown" })));
  expect(seen.list.filter(([name]) => name === "prototype").map(([, props]) => props)).toMatchObject([{ fixture: "shared" }, { fixture: "owner" }]);
});
