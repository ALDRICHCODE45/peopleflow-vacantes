import { csvText } from "../csv";
import { instantDay } from "../detail/detail-columns";
import { requesterLabel } from "../model";
import type { DeliveryTime } from "./model";
import { kindName, namesOf, vacancyTitle } from "./words";

const HEADER = ["Vacante", "Cliente o área", "Responsable", "Área", "Nivel", "Plantilla", "Se publicó", "Primer candidato", "Entregada", "Días hábiles en entregar", "Días hábiles al primero", "Días en pausa", "Candidatos prometidos", "Días hábiles tarde"];
/** One line per delivery, the oldest first: the dots of the chart. */
export const deliveryCsv = ({ deliveries, names }: Pick<DeliveryTime, "deliveries" | "names">) => csvText([HEADER, ...deliveries.map(one => [
  vacancyTitle(one.vacancy), requesterLabel(one.requester), namesOf(one.people, names), kindName("area", { id: one.area, name: "" }), kindName("level", { id: one.level, name: "" }), kindName("template", one.template ?? { id: "", name: "" }),
  instantDay(one.published_at), instantDay(one.first_at), instantDay(one.delivered_at), one.business_days, one.business_days_to_first, one.stopped_business_days, one.target, one.business_days_late ?? 0,
])]);
export const csvName = ({ from, to }: { from: string; to: string }) => `metricas-entregas-${from}-${to}.csv`;
