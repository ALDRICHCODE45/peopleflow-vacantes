import { ActionStatus, ActionStatusSlot } from "./action-status";

export function Missing() {
  return <span className="text-muted-foreground">No disponible</span>;
}

export function isUnreadable(unreadable: readonly string[] | undefined, field: string): boolean {
  return !!unreadable?.includes(field);
}

export function UnreadableNotice({ id, count, context }: { id: string; count: number; context: "board" | "list" | "inbox" | "participations" }) {
  if (!count) return null;
  const text = context === "board"
    ? count === 1
      ? "Falta 1 candidato en este tablero: no pudimos leer sus datos. Sigue en la vacante, sin cambios."
      : `Faltan ${count} candidatos en este tablero: no pudimos leer sus datos. Siguen en la vacante, sin cambios.`
    : context === "list"
      ? count === 1
        ? "Falta 1 candidato en esta lista: no pudimos leer sus datos. Sigue en tu base de talento."
        : `Faltan ${count} candidatos en esta lista: no pudimos leer sus datos. Siguen en tu base de talento.`
      : context === "participations"
        ? count === 1
          ? "Falta 1 proceso en esta lista: no pudimos leer sus datos."
          : `Faltan ${count} procesos en esta lista: no pudimos leer sus datos.`
        : count === 1
          ? "Falta 1 asunto en esta lista: no pudimos leerlo. Búscalo en el tablero de su vacante."
          : `Faltan ${count} asuntos en esta lista: no pudimos leerlos. Búscalos en el tablero de su vacante.`;
  return <ActionStatusSlot><ActionStatus id={id} tone="info" text={text} /></ActionStatusSlot>;
}
