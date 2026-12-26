import type { LocationValue } from "@/features/geo/model";
import { uploadValidation } from "@/features/candidate-cvs/model";
import { candidateSchema, cvLimits, type Candidate, type FieldIssue, type IntakeBody } from "./model";
import { phoneValue, phoneError } from "@/lib/phone";
export { phoneValue } from "@/lib/phone";
import type { EducationDraft } from "@/features/candidate/profile-draft";
import type { LanguageValue } from "@/features/languages/language-field";
import { withHttps } from "@/lib/links";
import { parseSkills } from "@/lib/skills";
export type Draft = {
  full_name: string; email: string; phone: string; dial: string; education: EducationDraft[]; residence: LocationValue;
  professional_title: string; current_company: string; years_of_experience: string; seniority: string; summary: string; skills: string;
  languages: LanguageValue[]; linkedin_url: string; portfolio_url: string;
};
/** It starts in Mexico, as the dial code does. */
export const emptyDraft = (): Draft => ({ full_name: "", email: "", phone: "", dial: "+52", education: [{ level: "", institution: "", field: "", status: "", start_year: "", end_year: "" }], residence: { country: "MX", state: null, municipality: null, postal_code: null }, professional_title: "", current_company: "", years_of_experience: "", seniority: "", summary: "", skills: "", languages: [], linkedin_url: "", portfolio_url: "" });
export function contact(draft: Draft) { return { email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email.trim()) ? draft.email.trim() : null, phone: phoneValue(draft.dial, draft.phone) }; }
export type Errors = Record<string, string>;
export function serverErrors(issues: FieldIssue[]): Errors {
 const messages = { required: "Completa este dato.", invalid: "Revisa este dato.", too_long: "Este dato es demasiado largo.", not_allowed: "Este dato no se permite aquí.", duplicate: "Quita el valor repetido." };
 const errors: Errors = {};
 for (const issue of issues) {
  let path = issue.field.replace(/^data\./, "").replace(/^candidate\./, "");
  if (path === "stage_id") {
   errors.stage_id = issue.code === "required" ? "Elige una etapa de ingreso." : issue.code === "not_allowed" ? "Esta etapa no permite ingresos. Elige otra." : "Elige una etapa de ingreso válida.";
   continue;
  }
  if (path === "candidate") path = "full_name";
  if (path === "contact") { errors.contact = "Agrega un correo o un teléfono."; continue; }
  if (path === "residence") path = "residence.country";
  if (path.startsWith("skills[")) path = "skills";
  const residenceRequired: Errors = { "residence.country": "Elige un país.", "residence.state": "Elige un estado.", "residence.municipality": "Elige un municipio." };
  errors[path] ??= (issue.code === "required" ? path === "education" ? "Agrega al menos un estudio." : residenceRequired[path] : undefined) ?? messages[issue.code];
 }
 return errors;
}
/** What is wrong, not just «revisa»: the fields whose format the person can mistype. */
export const specificMessages: Record<string, string> = {
 email: "Escribe un correo válido, por ejemplo nombre@empresa.com.",
 phone: "Escribe un teléfono válido, solo con dígitos.",
 linkedin_url: "Escribe un enlace válido, por ejemplo https://www.linkedin.com/in/nombre.",
 portfolio_url: "Escribe un enlace válido, por ejemplo https://www.sitio.com.",
 years_of_experience: "Escribe un número de 0 a 60, por ejemplo 1.5.",
 skills: "Cada habilidad debe tener entre 1 y 60 caracteres, hasta 30 en total.",
};
/** The rows that repeat, studies and languages: what is missing in each one. */
export function studyMessage(path: string): string | undefined {
 const field = /^(education|languages)\[?\.?\d+\]?\.(\w+)$/.exec(path);
 if (field?.[1] === "languages") return field[2] === "code" ? "Elige un idioma." : "Elige un nivel.";
 return field ? ({ level: "Elige un nivel de estudios.", status: "Elige un estatus.", start_year: "Escribe un año entre 1950 y 2100.", end_year: "Escribe un año entre 1950 y 2100." } as Record<string, string>)[field[2]] : undefined;
}
export function prepare(draft: Draft, stage: string, existing: IntakeBody["existing"], distinct: boolean, file: File | null, stages: readonly string[]): { errors: Errors; body: IntakeBody } {
 const errors: Errors = {};
 if (!stages.includes(stage)) errors.stage_id = "Elige una etapa activa.";
 const year = (value: string) => value === "" ? null : /^\d+$/.test(value) ? Number(value) : NaN;
 const raw: Record<string, unknown> = { full_name: draft.full_name.trim(), education: draft.education.map(study => ({ ...study, institution: study.institution.trim() || null, field: study.field.trim() || null, start_year: year(study.start_year), end_year: year(study.end_year) })), years_of_experience: draft.years_of_experience || null, seniority: draft.seniority || null, languages: draft.languages, email: draft.email.trim() || null, phone: phoneValue(draft.dial, draft.phone), residence: draft.residence };
 for (const key of ["professional_title", "current_company", "summary"] as const) if (draft[key].trim()) raw[key] = draft[key].trim();
 for (const key of ["linkedin_url", "portfolio_url"] as const) if (draft[key].trim()) raw[key] = withHttps(draft[key]);
 if (draft.skills.trim()) raw.skills = parseSkills(draft.skills);
 if (!existing) {
  if (!raw.full_name) errors.full_name = "Escribe el nombre completo.";
  if (!draft.email.trim() && !draft.phone.trim()) errors.contact = "Agrega un correo o un teléfono.";
  if (draft.phone.trim() && !raw.phone) errors.phone = phoneError(draft.dial);
  if (!draft.education.length) errors.education = "Agrega al menos un estudio.";
  if (!draft.residence.country) errors["residence.country"] = "Elige un país.";
  if (draft.residence.country === "MX") {
   if (!draft.residence.state) errors["residence.state"] = "Elige un estado.";
   if (!draft.residence.municipality) errors["residence.municipality"] = "Elige un municipio.";
  }
  const parsed = candidateSchema.safeParse(raw);
  if (!parsed.success) for (const issue of parsed.error.issues) {
   const path = issue.path.map((part, index) => typeof part === "number" ? `[${part}]` : `${index ? "." : ""}${part}`).join("");
   const key = path.startsWith("skills") ? "skills" : path;
   errors[key] ??= issue.code === "custom" ? issue.message : specificMessages[key] ?? studyMessage(key) ?? "Revisa este dato.";
  }
 }
 const fileError = file ? uploadValidation(file, cvLimits) : "Selecciona un CV.";
 if (fileError) errors.cv = fileError;
 return { errors, body: { stage_id: stage, existing, confirmed_distinct: existing ? false : distinct, candidate: existing ? null : raw as Candidate } };
}
