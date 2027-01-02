import { csvText } from "../csv";
import type { ProcessReport } from "./model";
import { isLast, limitText, piecesOf } from "./words";

const HEADER = ["Columna", "Llegaron", "Siguieron", "Volvieron", "Salieron", "Siguen aquí", "Hasta el cierre", "Contratadas", "Tardan (días hábiles)", "Tu límite", "Llegaron al límite", "Están hoy", "Detenidas hoy", "Pasos", "Lo que configuraste"];

/** The report as it is on the screen, one line per column. It has no names of people. */
export function reportCsv({ columns }: Pick<ProcessReport, "columns">): string {
  const lines = columns.map((column, index) => [
    column.name, column.arrived, column.moved_on, column.moved_back, column.left, column.here, column.ended, column.hired, isLast(column) ? null : column.median_business_days,
    isLast(column) ? null : limitText(column.limit), column.over_limit, column.here_now, column.stalled,
    column.steps.map(step => `${step.name}: ${step.people}`).join("; "),
    piecesOf(column, columns[index + 1]?.name).map(piece => `${piece.title}: ${piece.rows.length ? piece.rows.map(({ label, value }) => `${value} ${label.toLowerCase()}`).join(", ") : "sin actividad"}`).join("; "),
  ]);
  return csvText([HEADER, ...lines]);
}
export const csvName = ({ from, to }: { from: string; to: string }) => `metricas-proceso-${from}-${to}.csv`;
