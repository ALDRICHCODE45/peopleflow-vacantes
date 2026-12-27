import { afterEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";
import type { ReactNode } from "react";
vi.mock("@/components/ui/combobox", async importOriginal => ({
  ...await importOriginal<typeof import("@/components/ui/combobox")>(),
  ComboboxContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { CEFR_LEVELS, CEFR_LEVEL_LABELS, EDUCATION_LEVELS, EDUCATION_LEVEL_LABELS, SALARY_PERIOD_LABELS, SALARY_PERIODS } from "./model";
import { CANDIDATE_PROFILE } from "./prototype-candidate";
import { profileToDraft } from "./profile-draft";
import type { CandidateProfileDraft, ProfileDraftIssue } from "./profile-draft";
import { draftValueFromSelect, ProfileFormFields, toSelectItems } from "./profile-form-fields";

const locationSpy = vi.hoisted(() => vi.fn());
vi.mock("@/features/languages/use-language-catalog", () => ({ useLanguageCatalog: () => ({ status: "success", data: { items: [{ code: "es", name: "Español" }, { code: "en", name: "Inglés" }] }, retry: vi.fn() }) }));
vi.mock("@/features/geo/optional-location-field", () => ({ OptionalLocationField: (props: unknown) => { locationSpy(props); return null; }, RemoveLocationButton: ({ onRemove }: { onRemove: () => void }) => <button type="button" className="min-h-10 focus-visible:pf-focus-outline" aria-label="Quitar ubicación" onClick={onRemove}>Quitar</button> }));

// Source as text, so the coupling, token and side-effect contracts stay asserted here.
const SOURCE = readFileSync(join(process.cwd(), "src/features/candidate", "profile-form-fields.tsx"), "utf8");
const RAW_COLOR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|color-mix)\(/u;
/** The scalar draft fields in canonical group order; `languages` is the last draft field. */
const SCALARS = ["professionalTitle", "currentCompany", "yearsOfExperience", "summary", "dial", "phone", "linkedinUrl", "portfolioUrl", "seniority", "skills", "currentSalaryGross", "currentSalaryNet", "expectedSalary", "salaryCurrency", "expectedSalaryPeriod", "expectedSalaryBasis"] as const;
const LABELS: Readonly<Record<(typeof SCALARS)[number], string>> = {
  professionalTitle: "Título profesional", currentCompany: "Empresa actual o última", yearsOfExperience: "Años de experiencia", summary: "Resumen profesional",
  dial: "Lada de país", phone: "Teléfono", linkedinUrl: "Perfil de LinkedIn", portfolioUrl: "Portafolio o sitio web",
  seniority: "Seniority", skills: "Habilidades",
  currentSalaryGross: "Salario bruto actual", currentSalaryNet: "Salario neto actual", expectedSalary: "Salario esperado", salaryCurrency: "Moneda", expectedSalaryPeriod: "Periodo del salario esperado", expectedSalaryBasis: "¿Neto o bruto?",
};
const GROUPS = [["contact", "Contacto"], ["location", "Ubicación"], ["professional", "Perfil profesional"], ["trajectory", "Trayectoria"], ["education", "Formación académica"], ["skills", "Habilidades"], ["compensation", "Salario actual"], ["expectation", "Expectativas salariales"], ["languages", "Idiomas"]] as const;
const BOUNDED = [["yearsOfExperience", "60"], ["currentSalaryGross", "100000000"], ["currentSalaryNet", "100000000"], ["expectedSalary", "100000000"]] as const;
type ChangeSpy = Mock<(next: CandidateProfileDraft) => void>;

const draft = (patch: Partial<CandidateProfileDraft> = {}): CandidateProfileDraft => ({ ...profileToDraft(CANDIDATE_PROFILE), ...patch });
const renderFields = (options: { draft?: CandidateProfileDraft; issues?: readonly ProfileDraftIssue[] } = {}) => {
  const onChange = vi.fn<(next: CandidateProfileDraft) => void>();
  const view = render(<ProfileFormFields draft={options.draft ?? draft()} issues={options.issues ?? []} onChange={onChange} />);
  return { onChange, ...view };
};
/** The full next draft of the most recent emission; fails loudly instead of returning a default. */
const emitted = (spy: ChangeSpy): CandidateProfileDraft => {
  const call = spy.mock.calls.at(-1);
  if (call === undefined) throw new Error("expected at least one onChange call");
  return call[0];
};
const field = (container: HTMLElement, path: string) => container.querySelector(`[data-pf-profile-field="${path}"]`) as HTMLElement;
const input = (container: HTMLElement, path: string) => field(container, path) as HTMLInputElement;
const classes = (node: Element | null) => node?.getAttribute("class") ?? "";
const modulesOf = (source: string) => [...new Set([...source.matchAll(/from "([^"]+)"/gu)].map((match) => match[1]))].sort();
afterEach(cleanup);

describe("S3 and S4 profile field guidance", () => {
  it("S3 renders dial and phone side by side with described help and controlled dial edits", async () => {
    const base = draft();
    const { onChange } = renderFields({ draft: base });
    const dial = screen.getByLabelText("Lada de país");
    const phone = screen.getByLabelText("Teléfono");
    const help = screen.getByText("México: +52 y 10 dígitos. Otros países: lada y número, de 8 a 15 dígitos en total.");
    expect(dial.closest('[data-pf-profile-phone]')).toBe(phone.closest('[data-pf-profile-phone]'));
    expect(dial).toHaveAccessibleDescription(help.textContent!);
    expect(phone).toHaveAccessibleDescription(help.textContent!);
    expect(dial).toHaveRole("combobox");
    expect(dial).toHaveValue("México +52");
    fireEvent.change(dial, { target: { value: "Estados Unidos" } });
    fireEvent.click(await screen.findByRole("option", { name: "Estados Unidos +1" }));
    expect(emitted(onChange)).toEqual({ ...base, dial: "+1" });
  });
  it("S4 keeps the skills label accessible but visually hidden and describes the actual delimiters and limits", () => {
    const { container } = renderFields({ issues: [{ path: "skills", message: "Puedes registrar hasta 60 habilidades." }] });
    const skills = screen.getByLabelText("Habilidades");
    expect(container.querySelector('label[for="profile-skills"]')).toHaveClass("sr-only");
    const subhead = container.querySelector('[data-pf-profile-group="skills"] [data-pf-profile-subhead]');
    expect(subhead).toHaveTextContent("Habilidades");
    expect(subhead).not.toHaveClass("sr-only");
    const help = screen.getByText("Separa cada habilidad con una coma o un salto de línea. Ejemplo: React, SQL, Atención a clientes. Máximo 60 habilidades, de 60 caracteres cada una.");
    expect(skills).toHaveAccessibleDescription(`${help.textContent} Puedes registrar hasta 60 habilidades.`);
  });
});

describe("profile form fields inventory", () => {
  it("stacks the groups in one column and keeps long-form fields within a reading measure", () => {
    const { container } = renderFields();
    expect(container.querySelector('[data-pf-profile-fields]')).toHaveClass("flex", "flex-col", "gap-6");
    for (const label of ["Resumen profesional", "Habilidades"]) {
      expect(screen.getByLabelText(label).closest('[data-slot="input-group"]')).toHaveClass("max-w-prose");
    }
  });
  it("renders no card inside the editing section, a closing add action and fieldsets for language rows", () => {
    const { container } = renderFields();
    expect(container.querySelectorAll('[data-slot="card"]')).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Agregar idioma" }).closest('[data-pf-profile-group="languages"]')).not.toBeNull();
    for (const row of container.querySelectorAll('[data-pf-profile-language-row]')) {
      expect(row).toHaveAttribute("data-slot", "field-set");
      expect(row.className).not.toMatch(/rounded|bg-muted|border-border/u);
    }
  });
  it("renders the nine groups that the five sections distribute without a native control", () => {
    const { container, onChange } = renderFields();
    expect(onChange).not.toHaveBeenCalled();
    const groups = Array.from(container.querySelectorAll("[data-pf-profile-group]"));
    expect(groups.map((group) => group.getAttribute("data-pf-profile-group"))).toEqual(GROUPS.map(([slug]) => slug));
    const rendered = Array.from(container.querySelectorAll("[data-pf-profile-field]")).map((node) => node.getAttribute("data-pf-profile-field") as string);
    expect([...rendered].sort()).toEqual([...SCALARS, "location", "education.0.level", "education.0.institution", "education.0.field", "education.0.status", "education.0.start_year", "education.0.end_year", "languages.0.code", "languages.0.level", "languages.1.code", "languages.1.level"].sort());
    expect(container.querySelectorAll("[data-pf-profile-subhead]")).toHaveLength(9);
    expect(container.querySelectorAll("select")).toHaveLength(0);
  });

  it("maps every field to an explicit label, stable id and schema-aligned native metadata", () => {
    const { container } = renderFields();
    const current = draft();
    for (const path of SCALARS) {
      expect(input(container, path).id, path).toBe(`profile-${path}`);
      expect(container.querySelector(`label[for="profile-${path}"]`)?.textContent, path).toBe(LABELS[path]);
    }
    expect(input(container, "phone")).toHaveAttribute("type", "tel");
    expect(input(container, "phone")).toHaveAttribute("maxlength", "30");
    expect(input(container, "phone")).toHaveValue(current.phone);
    for (const path of ["linkedinUrl", "portfolioUrl"] as const) {
      expect(input(container, path), path).toHaveAttribute("type", "url");
      expect(input(container, path), path).toHaveAttribute("maxlength", "300");
      expect(input(container, path), path).toHaveValue(current[path]);
    }
    expect(input(container, "professionalTitle")).toHaveValue(current.professionalTitle);
    expect(input(container, "professionalTitle")).toHaveAttribute("maxlength", "120");
    expect(input(container, "salaryCurrency")).toHaveAttribute("maxlength", "3");
    expect(input(container, "salaryCurrency")).toHaveValue("MXN");
    for (const [path, max] of BOUNDED) {
      const node = input(container, path);
      expect([node.type, node.getAttribute("min"), node.getAttribute("max"), node.getAttribute("step")], path).toEqual(["number", "0", max, path === "yearsOfExperience" ? "0.1" : "1"]);
    }
    expect(input(container, "yearsOfExperience")).toHaveValue(9);
    expect(input(container, "expectedSalary")).toHaveValue(75000);
    for (const path of ["summary", "skills"] as const) {
      const node = field(container, path);
      expect([node.tagName, node.getAttribute("aria-describedby")], path).toEqual(["TEXTAREA", path === "skills" ? "profile-skills-help" : "profile-summary-count"]);
      expect(node).toHaveValue(current[path]);
    }
    expect(field(container, "summary")).toHaveAttribute("maxlength", "2000");
  });

  it("offers no birth date control: no date picker, no native date input, no field", () => {
    const { container } = renderFields();
    expect(container.querySelectorAll('input[type="date"]')).toHaveLength(0);
    expect(container.querySelectorAll('[data-slot="date-picker-field"]')).toHaveLength(0);
    expect(container.querySelectorAll("[data-pf-profile-hint], [id$='-hint']")).toHaveLength(0);
    expect(container.querySelector("#profile-birthDate")).toBeNull();
    expect(screen.queryByLabelText(/nacimiento/iu)).not.toBeInTheDocument();
    expect(SOURCE).not.toContain("date-picker-field");
    expect(SOURCE).not.toMatch(/birthDate|nacimiento|type:\s*"date"|type="date"/u);
    expect(screen.getByText("Puedes usar decimales, por ejemplo 1.5.")).toBeInTheDocument();
  });

  it("offers the exact closed vocabularies through the full shadcn Select composition", () => {
    const { container } = renderFields();
    const education = field(container, "education.0.level");
    const period = field(container, "expectedSalaryPeriod");
    const cefr = screen.getByLabelText("Nivel del idioma 1");
    for (const trigger of [education, period, cefr]) {
      expect(trigger.tagName).toBe("BUTTON");
      expect(trigger).toHaveAttribute("data-slot", "select-trigger");
      expect(trigger.querySelector('[data-slot="select-value"]')).not.toBeNull();
    }
    expect(education).toHaveTextContent(EDUCATION_LEVEL_LABELS.bachelor);
    expect(period).toHaveTextContent(SALARY_PERIOD_LABELS.monthly);
    expect(cefr).toHaveTextContent(CEFR_LEVEL_LABELS.C2);
    expect(toSelectItems([{ value: "", label: "Sin especificar" }, ...EDUCATION_LEVELS.map((value) => ({ value, label: EDUCATION_LEVEL_LABELS[value] }))])).toEqual([
      { value: null, label: "Sin especificar" },
      ...EDUCATION_LEVELS.map((value) => ({ value, label: EDUCATION_LEVEL_LABELS[value] })),
    ]);
    expect(draftValueFromSelect(null)).toBe("");
    for (const value of [...SALARY_PERIODS, ...CEFR_LEVELS]) expect(draftValueFromSelect(value)).toBe(value);
    for (const part of ["<SelectContent>", "<SelectGroup>", "<SelectItem", "onValueChange={(next) =>"]) expect(SOURCE).toContain(part);
  });
});

describe("profile form fields emissions", () => {
  it("uses optional municipality selection without postal and emits a complete draft when cleared", () => {
    const base = draft(); const { onChange } = renderFields({ draft: base });
    const props = locationSpy.mock.calls.at(-1)![0];
    expect(props).toMatchObject({ depth: "municipality", postalCode: false, label: "Ubicación", countryDescription: "Opcional. Algunas vacantes solo aceptan postulantes de ciertos países.", value: base.location });
    const empty = { country: null, state: null, municipality: null, postal_code: null };
    props.onChange(empty);
    expect(emitted(onChange)).toEqual({ ...base, location: empty });
  });
  it("emits one full immutable draft per scalar, number, textarea and select edit", () => {
    const base = draft();
    const before = JSON.stringify(base);
    const { onChange } = renderFields({ draft: base });
    fireEvent.change(screen.getByLabelText(LABELS.phone), { target: { value: `${base.phone}1` } });
    expect(emitted(onChange)).toEqual({ ...base, phone: `${base.phone}1` });
    expect(emitted(onChange)).not.toBe(base);
    expect(Object.keys(emitted(onChange)).sort()).toEqual(Object.keys(base).sort());
    expect(emitted(onChange).languages).toEqual(base.languages);
    expect(SOURCE).toContain("onChange(draftValueFromSelect(next))");
    fireEvent.change(screen.getByLabelText(LABELS.yearsOfExperience), { target: { value: "12" } });
    expect(emitted(onChange).yearsOfExperience).toBe("12");
    fireEvent.change(screen.getByLabelText(LABELS.yearsOfExperience), { target: { value: "" } });
    expect(emitted(onChange).yearsOfExperience).toBe("");
    fireEvent.change(screen.getByLabelText(LABELS.summary), { target: { value: `${base.summary}.` } });
    expect(emitted(onChange).summary).toBe(`${base.summary}.`);
    expect(emitted(onChange).skills).toBe(base.skills);
    fireEvent.change(screen.getByLabelText(LABELS.salaryCurrency), { target: { value: "" } });
    expect(emitted(onChange).salaryCurrency).toBe("");
    fireEvent.change(screen.getByLabelText(LABELS.salaryCurrency), { target: { value: "usd" } });
    expect(emitted(onChange).salaryCurrency).toBe("usd");
    expect(JSON.stringify(base)).toBe(before);
  });

  it("appends and removes language rows by position without mutating any row or array", () => {
    const base = draft();
    const before = JSON.stringify(base);
    const { onChange } = renderFields({ draft: base });
    expect(screen.getAllByRole("button", { name: /^Quitar idioma \d$/u })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Agregar idioma" }));
    const added = emitted(onChange);
    expect(added.languages).toEqual([...base.languages, { code: "", level: "" }]);
    expect(added.languages.at(-1)?.level).toBe("");
    expect(added.languages.at(-1)).not.toBe(base.languages[1]);
    fireEvent.click(screen.getByRole("button", { name: "Quitar idioma 1" }));
    expect(emitted(onChange).languages).toEqual([base.languages[1]]);
    expect(JSON.stringify(base)).toBe(before);
  });
});

describe("profile form fields error wiring", () => {
  const issues: readonly ProfileDraftIssue[] = [
    { path: "phone", message: "El teléfono debe tener al menos 5 caracteres." },
    { path: "phone", message: "Mensaje duplicado que debe ignorarse." },
    { path: "summary", message: "El resumen debe tener como máximo 2000 caracteres." },
    { path: "languages", message: "Puedes registrar hasta 20 idiomas." },
    { path: "languages.1.level", message: "El nivel del idioma debe ser uno de A1, A2, B1, B2, C1 o C2." },
  ];

  it("links only the failing controls to the first visible Spanish issue per path", () => {
    const { container } = renderFields({ issues });
    const phone = input(container, "phone");
    expect(phone).toHaveAttribute("aria-invalid", "true");
    expect(phone.getAttribute("aria-describedby")).toContain("profile-phone-error");
    expect(container.querySelector("#profile-phone-error")).toHaveTextContent(issues[0].message);
    expect(container.querySelector("#profile-phone-error")).not.toHaveTextContent("Mensaje duplicado");
    expect(input(container, "linkedinUrl")).not.toHaveAttribute("aria-invalid");
    expect(input(container, "linkedinUrl").getAttribute("aria-describedby")).toBeNull();
    expect(container.querySelectorAll('[id$="-error"]')).toHaveLength(3);
    expect(screen.getByText("Puedes registrar hasta 20 idiomas.")).toHaveAttribute("data-slot", "field-error");
    const level = screen.getByLabelText("Nivel del idioma 2");
    expect(level).toHaveAttribute("aria-invalid", "true");
    expect(level.getAttribute("aria-describedby")).toBe("profile-language-1-level-error");
    expect(container.querySelector("#profile-language-1-level-error")).toHaveTextContent(issues[4].message);
    expect(screen.getByLabelText("Idioma 1")).not.toHaveAttribute("aria-invalid", "true");
    expect(field(container, "summary")).toHaveAttribute("aria-invalid", "true");
  });

  it("renders no error affordance and no invented validation when there are no issues", () => {
    const { container } = renderFields({ issues: [] });
    expect(container.querySelectorAll('[id$="-error"]')).toHaveLength(0);
    expect(container.querySelectorAll('[aria-invalid="true"]')).toHaveLength(0);
    expect(field(container, "summary").getAttribute("aria-describedby")).toBe("profile-summary-count");
  });
});

describe("profile form fields composition", () => {
  it("frames the fields in nine quiet groups without cards, heading chips or section blurbs", () => {
    const { container } = renderFields();
    const sections = Array.from(container.querySelectorAll("[data-pf-profile-group]"));
    expect(sections).toHaveLength(9);
    expect(container.querySelectorAll('[data-slot="card"]')).toHaveLength(0);
    expect(container.querySelectorAll("[data-pf-profile-section-icon]")).toHaveLength(0);
    expect(container.querySelectorAll("[data-pf-profile-section-hint]")).toHaveLength(0);
    expect(container.querySelectorAll('[data-slot="field-description"]')).toHaveLength(3);
    for (const label of container.querySelectorAll('[data-slot="field-label"]')) expect(label.querySelector("svg")).toBeNull();
    expect(SOURCE).not.toMatch(/PhoneIcon|Link2Icon|Globe2Icon|CalendarDaysIcon|MapPinnedIcon|EarthIcon|BadgeCheckIcon|Building2Icon|AwardIcon|ScrollTextIcon|GraduationCapIcon|BookOpenIcon|SparklesIcon|BanknoteIcon|CoinsIcon|HashIcon|WalletIcon|CalendarClockIcon|LanguagesIcon/u);
    expect(SOURCE).not.toContain("blurb");
    expect(SOURCE).not.toMatch(/<Card|ui\/card/u);
    expect(SOURCE).toContain("LanguageListEditor");
    expect(SOURCE).toContain("EducationFields");
    expect(SOURCE).not.toContain("hover:ring");
    expect(SOURCE).not.toContain("ring-primary");
    expect(sections.map((node) => [node.getAttribute("data-pf-profile-group"), node.querySelector("legend")?.textContent])).toEqual(GROUPS.map(([slug, legend]) => [slug, legend]));
    const grids = Array.from(container.querySelectorAll("[data-pf-profile-fields-grid]"));
    expect(grids).toHaveLength(8);
    const columns = grids.map((grid) => classes(grid).match(/sm:grid-cols-(?:\d+|\[[^\]]+\])/u)?.[0] ?? "");
    expect(new Set(columns).size).toBeGreaterThanOrEqual(3);
    expect(container.querySelectorAll("[data-pf-profile-fields-grid] [class*='col-span-']").length).toBeGreaterThanOrEqual(6);
  });

  it("titles each group with a visible sub-heading while the group legend stays sr-only", () => {
    const { container } = renderFields();
    const subheads = Array.from(container.querySelectorAll("[data-pf-profile-subhead]"));
    expect(subheads.map((node) => node.textContent)).toEqual(GROUPS.map(([, legend]) => legend));
    for (const node of subheads) {
      expect(node).toHaveAttribute("aria-hidden", "true");
      expect(classes(node)).not.toContain("sr-only");
    }
    for (const legend of container.querySelectorAll("[data-pf-profile-group] > [data-slot='field-legend']")) expect(classes(legend)).toContain("sr-only");
    expect(container.querySelectorAll("[data-slot='card-header']")).toHaveLength(0);
  });

  it("counts the summary against its 2000-character limit as the candidate types", () => {
    const { container, rerender, onChange } = renderFields({ draft: draft({ summary: "Hola" }) });
    expect(container.querySelector("#profile-summary-count")).toHaveTextContent("4 / 2000 caracteres");
    expect(field(container, "summary")).toHaveAttribute("maxlength", "2000");
    rerender(<ProfileFormFields draft={draft({ summary: "x".repeat(2000) })} issues={[]} onChange={onChange} />);
    expect(container.querySelector("#profile-summary-count")).toHaveTextContent("2000 / 2000 caracteres");
  });

  it("keeps contextual adornments on the numeric fields without helper lines", () => {
    const { container } = renderFields();
    for (const path of ["yearsOfExperience", "currentSalaryGross", "currentSalaryNet", "expectedSalary"] as const) {
      const control = input(container, path);
      const group = control.closest('[data-slot="input-group"]');
      expect(group, path).not.toBeNull();
      expect(group?.querySelector("[data-slot=input-group-addon]")?.textContent ?? "", path).toMatch(/[a-zA-Z]/u);
      expect(control, path).not.toHaveAttribute("aria-describedby");
      expect(container.querySelector(`#profile-${path}-hint`), path).toBeNull();
    }
    expect(input(container, "yearsOfExperience")).toHaveValue(9);
    expect(input(container, "expectedSalary")).toHaveValue(75000);
  });

  it("keeps controls on shadcn fields and language row numbers as text, with one divider and no date picker", () => {
    const { container } = renderFields();
    expect(container.querySelectorAll('[data-slot="field-set"]')).toHaveLength(9 + draft().languages.length + draft().education.length);
    expect(container.querySelectorAll('[data-slot="field"]')).toHaveLength(SCALARS.length + 2 * draft().languages.length + 6 * draft().education.length);
    expect(container.querySelectorAll('[data-slot="field-legend"]')).toHaveLength(9 + draft().languages.length + draft().education.length);
    expect(container.querySelectorAll('[data-slot="field-description"]')).toHaveLength(3);
    expect(container.querySelectorAll('[data-slot="field-label"]')).toHaveLength(SCALARS.length + 2 * draft().languages.length + 6 * draft().education.length);
    expect(container.querySelectorAll('[data-slot="input-group"]')).toHaveLength(SCALARS.length + 3);
    expect(container.querySelectorAll('[data-slot="date-picker-field"]')).toHaveLength(0);
    expect(container.querySelectorAll('[data-slot="badge"]')).toHaveLength(0);
    expect(container.querySelector('[data-pf-profile-fields]')).toHaveClass("flex-col");
    expect(container.querySelectorAll("[data-pf-profile-divider]")).toHaveLength(0);
    expect(container.querySelectorAll('[data-slot="select-trigger"]')).toHaveLength(3 + draft().languages.length + 2 * draft().education.length);
    for (const trigger of container.querySelectorAll('[data-slot="select-trigger"]')) expect(trigger.querySelector('[data-slot="select-value"]')).not.toBeNull();
    expect(container.querySelectorAll('[style]:not([aria-hidden="true"])')).toHaveLength(0);
  });
});

describe("profile form fields contract", () => {
  it("keeps 40px targets, visible focus, token-only paint and responsive grids", () => {
    const { container } = renderFields();
    for (const node of container.querySelectorAll("input:not([aria-hidden='true']), button")) expect(`${classes(node)} ${classes(node.closest('[data-slot="input-group"]'))}`).toMatch(/(?:min-h-10|size-10)/u);
    for (const node of container.querySelectorAll("textarea")) expect(classes(node)).toContain("min-h-24");
    // Every editable control carries the visible focus ring itself, or inherits it from its input-group frame.
    for (const node of container.querySelectorAll("input:not([aria-hidden='true']), textarea, button")) {
      const frameRing = classes(node.closest('[data-slot="input-group"]')).includes("focus-visible]:pf-focus-outline");
      expect(classes(node).includes("focus-visible:pf-focus-outline") || frameRing, node.tagName).toBe(true);
    }
    const grids = Array.from(container.querySelectorAll("[data-pf-profile-fields-grid]"));
    expect(grids).toHaveLength(8);
    for (const grid of grids) expect([classes(grid).includes("grid-cols-1"), /sm:grid-cols-(?:\d+|\[[^\]]+\])/u.test(classes(grid))]).toEqual([true, true]);
    const columns = grids.map((grid) => classes(grid).match(/sm:grid-cols-(?:\d+|\[[^\]]+\])/u)?.[0] ?? "");
    expect(new Set(columns).size).toBeGreaterThanOrEqual(3);
    expect(classes(grids[1])).toContain("sm:grid-cols-2");
    expect(input(container, "phone").closest('[data-pf-profile-group]')).toHaveAttribute("data-pf-profile-group", "contact");
    for (const grid of grids) expect(classes(grid)).not.toMatch(/(?:^|\s)flex(?:\s|$)/u);
    const row = container.querySelector("[data-pf-profile-language-row]") as HTMLElement;
    const rowGrid = row.querySelector("[data-pf-profile-language-grid]") as HTMLElement;
    expect(row).toHaveAttribute("data-slot", "field-set");
    expect(rowGrid).toHaveClass("grid-cols-[minmax(0,1fr)_auto]", "sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]");
    expect(SOURCE).toContain("motion-reduce:transition-none");
    expect(container.querySelector("[data-pf-profile-language-add]")).toHaveTextContent("Agregar idioma");
    expect(container.querySelectorAll("[data-slot='select-trigger']")).toHaveLength(3 + draft().languages.length + 2 * draft().education.length);
    expect(container.querySelectorAll("[data-pf-profile-language-remove], [data-pf-profile-language-add]")).toHaveLength(3);
    expect(RAW_COLOR.test(Array.from(container.querySelectorAll("[class]")).map(classes).join(" "))).toBe(false);
    expect(container.querySelectorAll('[style]:not([aria-hidden="true"])')).toHaveLength(0);
    expect(SOURCE).not.toMatch(/w-\[\d+px\]|overflow-x|w-screen/u);
    expect(SOURCE).not.toContain("<select");
  });

  it("stays a controlled, form-free and validation-free surface with no side effect or fixture", () => {
    const { container } = renderFields();
    expect(container.querySelectorAll("form")).toHaveLength(0);
    expect(container.querySelectorAll('[role="alert"]')).toHaveLength(0);
    expect(container.querySelectorAll('[role="group"]').length).toBeGreaterThan(0);
    expect(container.querySelectorAll('[type="submit"], [type="reset"]')).toHaveLength(0);
    expect(modulesOf(SOURCE)).toEqual(["./model", "./profile-draft", "@/components/forms/dial-code-field", "@/components/ui/field", "@/components/ui/input-group", "@/components/ui/select", "@/features/candidate/education-fields", "@/features/geo/model", "@/features/geo/optional-location-field", "@/features/languages/language-field", "@/lib/expected-salary"]);
    expect(SOURCE).toMatch(/^"use client";/u);
    for (const forbidden of ["email", "fullName", "userId", "createdAt", "updatedAt", "cv", "auth", "password", "useState", "useReducer", "useEffect", "useRef", "<form", "onSubmit", "submit", "reset", "fetch(", "XMLHttpRequest", "localStorage", "sessionStorage", "indexedDB", "navigator.", "document.", "window.", "useRouter", "next/navigation", "setTimeout", "setInterval", "Math.random", "Date.now", "prototype-", "profile-draft.test", "parseProfileDraft", "safeParse", "validate"]) {
      expect(SOURCE, `profile-form-fields.tsx must not declare ${forbidden}`).not.toContain(forbidden);
    }
    expect(SOURCE).not.toMatch(/from "react|from "react-dom/u);
  });
});

describe("phone keyboards and autofill (vacancy-phone S12)", () => {
  it.each([
    ["phone", { autocomplete: "tel-national", type: "tel" }],
    ["linkedinUrl", { autocomplete: "off", type: "url" }],
    ["portfolioUrl", { autocomplete: "url", type: "url" }],
    ["professionalTitle", { autocomplete: "organization-title" }],
    ["currentCompany", { autocomplete: "organization" }],
    ["yearsOfExperience", { inputmode: "decimal", type: "number" }],
    ["currentSalaryGross", { inputmode: "numeric", type: "number" }],
    ["currentSalaryNet", { inputmode: "numeric", type: "number" }],
    ["expectedSalary", { inputmode: "numeric", type: "number" }],
    ["salaryCurrency", { autocapitalize: "characters", autocomplete: "off" }],
  ])("%s", (path, attributes) => {
    const { container } = render(<ProfileFormFields draft={draft()} issues={[]} onChange={() => {}} />);
    const field = container.querySelector(`input[data-pf-profile-field="${path}"]`)!;
    for (const [name, value] of Object.entries(attributes)) expect(field, name).toHaveAttribute(name, value);
    expect(field).toHaveAttribute("enterkeyhint", "done"); // Enter saves the section
  });
});
