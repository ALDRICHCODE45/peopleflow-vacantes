import { csvText } from "../csv";
import { areaName } from "../delivery/words";
import { requesterKindLabel } from "../model";
import type { ClientsReport } from "./model";
import { nameOf, percent } from "./words";

const HEADER = ["Cliente o área", "Tipo", "Vacantes pedidas", "Puestos", "Cubiertas", "Abiertas", "Cerradas sin contratar", "Abiertas hoy en total", "Reemplazos", "Últimos meses", "Meses anteriores", "Áreas",
  "Vacantes entregadas", "Días hábiles en entregarle", "Entregadas a tiempo", "Respuestas", "Días hábiles en contestar", "Dijo que sí", "% que sí", "Esperan su respuesta", "Contratados", "No se quedaron"];
/** One line per client or area, in the order of the page. */
export const clientsCsv = ({ clients }: Pick<ClientsReport, "clients">) => csvText([HEADER, ...clients.map(one => [
  nameOf(one), requesterKindLabel(one.requester?.kind ?? null), one.asked, one.seats, one.filled, one.open, one.closed, one.open_now, one.replacements, one.recent, one.before, one.areas.map(areaName).join(", "),
  one.delivery.deliveries, one.delivery.median_business_days, one.delivery.on_time, one.answers?.total ?? null, one.answers?.median_business_days ?? null, one.answers?.yes ?? null, one.answers ? percent(one.answers.yes, one.answers.total) : null, one.answers?.waiting ?? null, one.hired, one.left,
])]);
export const csvName = ({ from, to }: { from: string; to: string }) => `metricas-clientes-${from}-${to}.csv`;
