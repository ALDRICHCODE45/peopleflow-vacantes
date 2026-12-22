// T6 (odd/tasks/ui-audit-fixes.md, L14): the board list's edge cases for the compact desktop card, served by the fixture API
// for `/v2/jobs?q=tarjeta-casos` (tests/e2e/public-board-card.spec.ts). Already in the public v2 list shape (decoded by the
// product schema in tests/fixtures/jobs-server.test.ts). Publication times are relative to the request, so «Nueva», «Hace 3 h»
// and «Ayer» stay true whatever day the suite runs. Logos use a host the spec answers (or fails) with page.route.
import { publicItem } from "./public-jobs.mjs";

export const CARD_EDGE_CASES_Q = "tarjeta-casos";
export const CARD_LOGO_OK = "https://logos.peopleflow.test/grupo-altavista.svg";
export const CARD_LOGO_BROKEN = "https://logos.peopleflow.test/no-existe.png";

const HOUR = 3_600_000;
const id = (n) => `0198f5a2-7c1b-7ddd-9c2e-c0de${String(n).padStart(8, "0")}`;
const company = (n, name, logo_url = null) => ({ id: `0198f5a2-7c1b-7ddd-9c2e-c0c0${String(n).padStart(8, "0")}`, name, logo_url });
const monthly = (min, max) => ({ mode: "range", amount: null, min, max, currency: "MXN", pay_period: "monthly", basis: "gross" });

export function cardEdgeCaseItems(now = Date.now()) {
  // Whole days for «Hace N días»: the label counts UTC calendar days, so extra hours change it near midnight UTC.
  const ago = (hours) => new Date(now - hours * HOUR).toISOString();
  // publicItem() drops the logo (its seeds have none): the edge cases set their own company afterwards.
  const base = (n, seed) => ({ ...publicItem({ id: id(n), title: seed.title, description: "Detalle completo en la vacante.", work_mode: seed.work_mode ?? "onsite",
    employment_type: "full_time", seniority: "semi_senior", salary_currency: "MXN", location: seed.location, published_at: seed.published_at, company: seed.company }), company: seed.company });
  const vacancy = (n, seed, patch) => ({ ...base(n, seed), ...patch });
  return [
    // 1. The reference card: logo, «Nueva», 3 skills + «+1», a monthly range.
    vacancy(1, { title: "Analista de Nómina", location: "Cuauhtémoc, Ciudad de México", work_mode: "hybrid", published_at: ago(3), company: company(1, "Grupo Altavista", CARD_LOGO_OK) },
      { skills_preview: ["Nómina", "IMSS", "CONTPAQi", "Excel"], skills_total: 4, compensation: monthly("22000.00", "26000.00") }),
    // 2. A 200-character title (the product maximum) and a very long company, a logo that fails (initials), six of nine skills, no salary, remote from 4 countries.
    vacancy(2, { title: "Desarrollador(a) Backend Senior para la plataforma de pagos, cobranza y conciliación bancaria en tiempo real con equipos distribuidos en México, Colombia y Argentina; guardias rotativas, viajes cortos", work_mode: "remote", published_at: ago(4 * 24),
      company: company(2, "Soluciones Financieras Integrales del Bajío para la Banca de Desarrollo, el Comercio Exterior y los Servicios Fiduciarios de Inversión Regional, Sociedad Anónima Promotora de Inversión de C.V.", CARD_LOGO_BROKEN) },
    { location: null, location_label: null, remote_scope: { kind: "countries", countries: [{ id: "MX", name: "México" }, { id: "CO", name: "Colombia" }, { id: "AR", name: "Argentina" }, { id: "CL", name: "Chile" }] },
      skills_preview: ["Go", "PostgreSQL", "Kafka", "gRPC", "Kubernetes", "Terraform"], skills_total: 9, compensation: null }),
    // 3. A long place, very long skill names, and a very large yearly range in USD.
    vacancy(3, { title: "Gerente regional de operaciones logísticas", location: "San Nicolás de los Garza, Nuevo León, Zona Metropolitana Extendida Noreste", published_at: ago(26), company: company(3, "Logística Norteña del Golfo") },
      { skills_preview: ["Conciliación bancaria multimoneda con normativa CNBV y SAT", "Gestión de almacenes de alta rotación y cadena de frío", "Power BI"], skills_total: 3,
        compensation: { mode: "range", amount: null, min: "1234567.00", max: "98765432.00", currency: "USD", pay_period: "yearly", basis: "gross" } }),
    // 4. An hourly net amount, no skills, published 10 days ago (absolute date).
    vacancy(4, { title: "Enfermera(o) General, turno nocturno", location: "Coyoacán, Ciudad de México", published_at: ago(10 * 24), company: company(4, "Hospital San Ángel Sur") },
      { skills_preview: [], skills_total: 0, compensation: { mode: "fixed", amount: "185.50", min: null, max: null, currency: "MXN", pay_period: "hourly", basis: "net" } }),
    // 5. A legacy vacancy with the fewest fields: no place, no salary, no skills.
    { ...base(5, { title: "Auxiliar Contable", work_mode: "remote", published_at: ago(30 * 24), company: company(5, "Despacho Treviño y Asociados") }),
      source: "legacy", location: null, location_label: null, remote_scope: null, work_schedule: null, contract_type: null, professional_area: null,
      seniority: "junior", legacy_employment_type: "part_time", compensation: null, legacy_salary: null,
      benefits_preview: { predefined: [], custom: [] }, benefits_total: 0, skills_preview: [], skills_total: 0, applicants: null, screening_questions: null,
      excerpt: null, excerpt_truncated: false },
    // 6. One unbroken 70-character word in the title, one skill of twelve.
    vacancy(6, { title: "Ingeniería de Plataformas para la plataformaoperativadedatosyobservabilidadintegraldistribuida", location: "Zapopan, Jalisco", published_at: ago(0.2), company: company(6, "Caravana Digital") },
      { skills_preview: ["Observabilidad"], skills_total: 12, compensation: monthly("45000.00", "60000.00") }),
  ];
}
