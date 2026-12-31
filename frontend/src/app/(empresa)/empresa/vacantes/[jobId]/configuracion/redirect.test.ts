import { createRequire } from "node:module";
import { expect, it } from "vitest";
import nextConfig from "../../../../../../../next.config";

const { pathToRegexp } = createRequire(import.meta.url)("next/dist/compiled/path-to-regexp") as {
  pathToRegexp: (source: string) => RegExp;
};
const id = "123e4567-e89b-42d3-a456-426614174000";

async function rules() {
  return (await nextConfig.redirects?.()) ?? [];
}

const findRedirect = async (path: string) => (await rules()).find(r => pathToRegexp(r.source).test(path));

it("redirects old module slugs to their new sections with anchors", async () => {
  const cases: [string, string][] = [
    ["columnas", "proceso"],
    ["automatizaciones", "proceso"],
    ["solicitud", "entrega"],
    ["checklist", "evaluacion#checklist"],
    ["psicometria", "evaluacion#prueba"],
    ["equipo", "personas"],
    ["cliente", "personas#cliente"],
  ];
  for (const [old, destination] of cases) {
    const found = await findRedirect(`/empresa/vacantes/${id}/configuracion/${old}`);
    expect(found, `${old} → ${destination}`).toMatchObject({ destination: `/empresa/vacantes/:jobId/configuracion/${destination}`, permanent: false });
  }
});

it("does not redirect the configuration root or the new section slugs", async () => {
  const matches = async (path: string) => (await rules()).some(r => pathToRegexp(r.source).test(path));
  for (const path of [
    `/empresa/vacantes/${id}/configuracion`,
    `/empresa/vacantes/${id}/configuracion/proceso`,
    `/empresa/vacantes/${id}/configuracion/entrega`,
    `/empresa/vacantes/${id}/configuracion/evaluacion`,
    `/empresa/vacantes/${id}/configuracion/personas`,
    `/empresa/vacantes/${id}/documentos`,
    "/empresa/vacantes/bad/configuracion/columnas",
    "/empresa/vacantes/backend-developer-senior/configuracion/columnas",
  ]) expect(await matches(path), path).toBe(false);
});

it("matches only canonical vacancy ids", async () => {
  const found = await findRedirect(`/empresa/vacantes/${id.toUpperCase()}/configuracion/columnas`);
  expect(found).toBeDefined();
  expect(await findRedirect("/empresa/vacantes/bad/configuracion/columnas")).toBeUndefined();
});
