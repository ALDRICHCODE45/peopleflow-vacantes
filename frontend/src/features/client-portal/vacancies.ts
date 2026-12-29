import { z } from "zod";
import { plainDay } from "./dates";

/** Shapes of `docs/contracts/client-portal-v1.md` §5: how the vacancies of a client go. What is off is null. */
const id = z.string().uuid();
const instant = z.string().datetime({ offset: true });
const count = z.number().int().min(0);

/** The five moments, in the words of the client, in the order they happen. */
export const STOPS = ["searching", "reviewing", "with_you", "advancing", "hired"] as const;
export type Stop = (typeof STOPS)[number];
export const STOP_NAMES: Readonly<Record<Stop, string>> = { searching: "Buscando", reviewing: "Revisando", with_you: "Contigo", advancing: "Entrevista", hired: "Contratado" };

export const pathSchema = z.object({ searching: count, reviewing: count, with_you: count, advancing: count, hired: count });
export type Path = z.infer<typeof pathSchema>;

const vacancyShape = {
  id, title: z.string(), openings: count, hired: count.nullable(), since: z.string(), target_date: z.string().nullable(),
  contact: z.object({ name: z.string(), email: z.string() }).nullable(), path: pathSchema.nullable(),
};
export const vacancySchema = z.object(vacancyShape);
export type Vacancy = z.infer<typeof vacancySchema>;

export const homeSchema = z.object({
  waiting: z.object({ people: count, batches: z.array(z.object({ id, vacancy_title: z.string(), people: count, due_at: instant.nullable() })), agreements: count }),
  vacancies: z.array(vacancySchema),
  covered: z.array(z.object({ id, title: z.string(), days: count })),
});
export type Home = z.infer<typeof homeSchema>;

const presentedSchema = z.object({ submission_id: id.nullable(), batch_id: id.nullable(), name: z.string(), title: z.string().nullable(), interview_at: instant.nullable() });
export type Presented = z.infer<typeof presentedSchema>;
const unnamedSchema = z.object({ title: z.string().nullable(), years: z.string().nullable(), skills: z.array(z.string()) });
export type Unnamed = z.infer<typeof unnamedSchema>;

export const vacancyDetailSchema = z.object({
  ...vacancyShape,
  stops: z.object({
    searching: z.array(unnamedSchema).nullable(), reviewing: z.array(unnamedSchema).nullable(),
    with_you: z.array(presentedSchema), advancing: z.array(presentedSchema), hired: z.array(presentedSchema),
  }).nullable(),
  times: z.object({ ours: count, yours: count }).nullable(),
});
export type VacancyDetail = z.infer<typeof vacancyDetailSchema>;

export const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

/** «1 plaza», «2 de 6 plazas cubiertas». Without its progress nobody has said how many are covered. */
function openingsText({ openings, hired }: Pick<Vacancy, "openings" | "hired">): string {
  if (!hired) return many(openings, "plaza", "plazas");
  if (openings <= 1) return "Plaza cubierta";
  return hired >= openings ? `Las ${openings} plazas cubiertas` : `${hired} de ${openings} plazas cubiertas`;
}

/** «1 plaza, desde el 8 de diciembre». With somebody hired, «desde» would say when that happened. */
export const vacancyLine = (vacancy: Vacancy, today: string) => `${openingsText(vacancy)}${vacancy.hired ? ". Empezamos el" : ", desde el"} ${plainDay(vacancy.since, today)}`;

/** What was agreed about the day, while there is somebody left to hire. */
export function targetText({ target_date: day, openings, hired }: Vacancy, today: string): string | null {
  if (!day || (hired ?? 0) >= openings) return null;
  return `La meta ${day < today ? "era" : "es"} ${openings === 1 ? "cubrirla" : "cubrirlas"} antes del ${plainDay(day, today)}`;
}

/** What involves them goes first; the rest stays as it came, the newest first, and at the end what shows nothing of how it goes. */
export function inOrder(vacancies: Vacancy[]): Vacancy[] {
  const rank = ({ path }: Vacancy) => (!path ? 3 : path.with_you > 0 ? 0 : path.advancing > 0 ? 1 : 2);
  return [...vacancies].sort((a, b) => rank(a) - rank(b));
}

/** Where the page opens: what waits for them, then the closest to the end that has somebody. */
export function firstStop(path: Path): Stop {
  return (["with_you", "advancing", "reviewing", "searching", "hired"] as const).find(stop => path[stop] > 0) ?? "searching";
}

const YEARS: Readonly<Record<string, string>> = { "0-1": "Menos de 1 año", "1-3": "1 a 3 años", "3-5": "3 a 5 años", "5-8": "5 a 8 años", "8-10": "8 a 10 años", "10+": "Más de 10 años" };

/** Two lines about somebody without their data. Null when there is nothing to say of them. */
export function unnamedWords({ title, years, skills }: Unnamed): { title: string; detail: string } | null {
  const said = years ? YEARS[years] : undefined;
  const listed = skills.join(", ");
  if (title) return { title, detail: [said, listed].filter(Boolean).join(". ") };
  if (said) return { title: `${said} de experiencia`, detail: listed };
  return listed ? { title: listed, detail: "" } : null;
}
