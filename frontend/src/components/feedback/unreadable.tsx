import { ActionStatus, ActionStatusSlot } from "./action-status";

/** What a page says when the API sent something it cannot read (odd/tasks/tolerant-reads.md S6): never that the person left it empty. */
export const UNAVAILABLE = "No disponible";
export const Unavailable = () => <span className="text-muted-foreground">{UNAVAILABLE}</span>;
export const isUnreadable = (unreadable: readonly string[] | undefined, ...fields: string[]): boolean => fields.some(field => !!unreadable?.includes(field));

const NOTICES = {
  board: ["Falta 1 candidato en este tablero: no pudimos leer sus datos. Sigue en la vacante, sin cambios.", (n: number) => `Faltan ${n} candidatos en este tablero: no pudimos leer sus datos. Siguen en la vacante, sin cambios.`],
  talent: ["Falta 1 candidato en esta lista: no pudimos leer sus datos. Sigue en tu base de talento.", (n: number) => `Faltan ${n} candidatos en esta lista: no pudimos leer sus datos. Siguen en tu base de talento.`],
  inbox: ["Falta 1 asunto en esta lista: no pudimos leerlo. Búscalo en el tablero de su vacante.", (n: number) => `Faltan ${n} asuntos en esta lista: no pudimos leerlos. Búscalos en el tablero de su vacante.`],
  calendar: ["Falta 1 entrevista en tu calendario: no pudimos leer sus datos. Sigue agendada.", (n: number) => `Faltan ${n} entrevistas en tu calendario: no pudimos leer sus datos. Siguen agendadas.`],
  processes: ["Falta 1 proceso en esta lista: no pudimos leer sus datos.", (n: number) => `Faltan ${n} procesos en esta lista: no pudimos leer sus datos.`],
} as const;

/** How many are not in a list because they could not be read; nothing when all of them are. */
export function UnreadableNotice({ id, count = 0, list }: { id: string; count?: number; list: keyof typeof NOTICES }) {
  if (!count) return null;
  const [one, many] = NOTICES[list];
  return <ActionStatusSlot><ActionStatus id={id} tone="info" text={count === 1 ? one : many(count)} /></ActionStatusSlot>;
}
