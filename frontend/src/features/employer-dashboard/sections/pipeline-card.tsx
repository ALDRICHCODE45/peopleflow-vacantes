"use client";
import { useId } from "react";
import { Users } from "lucide-react";
import { SectionEmpty } from "@/components/feedback/state-card";
import { Figure } from "@/features/company-metrics/figure";
import { fullest } from "@/features/company-metrics/choice";
import { number, plural, STAGE_KINDS } from "@/features/company-metrics/model";
import { CHART_ACCENT } from "@/features/company-metrics/palette";
import { CARD } from "@/features/company-metrics/sections/summary-strip";
import { cn } from "@/lib/utils";
import type { Drill } from "../drilldown";
import type { PipelineSection } from "../model";
import { CardHead, FootLink } from "../section";

type ColumnFigure = PipelineSection["columns"][number];
/** What fits beside «Necesita atención»; the rest is one click away. */
const MOST_COLUMNS = 7;
const COLUMN_BAR = "color-mix(in oklab, var(--primary) 28%, var(--pf-tint-base))";
const see = (count: number, singular: string, pluralForm: string, tail = "") => `Ver ${count === 1 ? `el 1 ${singular}` : `los ${number.format(count)} ${pluralForm}`}${tail}`;

/** «Candidatos por columna» (before «Pipeline por etapa»): today's candidates by the columns of the company, its stalled people and the column that holds most of them. */
export function PipelineCard({ data, drill }: { data: PipelineSection; drill: Drill }) {
  const headingId = useId();
  const total = data.columns.reduce((sum, column) => sum + column.candidates, 0);
  const stalled = data.columns.reduce((sum, column) => sum + column.stalled, 0);
  const max = Math.max(0, ...data.columns.map(column => column.candidates));
  // Rule 8: one accent bar, the column holding the most stalled people.
  const hot = data.columns.reduce<ColumnFigure | null>((top, column) => column.stalled > (top?.stalled ?? 0) ? column : top, null);
  const { shown, hidden } = fullest(data.columns, MOST_COLUMNS), left = hidden.reduce((sum, column) => sum + column.candidates, 0);
  const caption = total > 0 && <>Hoy · <Figure href={drill({ kind: "candidates", params: { stage_kind: STAGE_KINDS.join(",") } }, total)}
    label={see(total, "candidato activo", "candidatos activos")} className="font-medium">{number.format(total)}</Figure> {total === 1 ? "candidato" : "candidatos"}</>;
  return <article aria-labelledby={headingId} className={cn(CARD, "flex-1")}>
    <CardHead id={headingId} title="Candidatos por columna" caption={caption} />
    {total === 0
      ? <SectionEmpty icon={Users} tone="empty" title="Sin candidatos en proceso" description="Aquí verás cuántas personas hay en cada columna de tus vacantes abiertas." />
      : <ul className="flex flex-col gap-4">
        {shown.map(column => {
          const { name } = column, isHot = column === hot;
          return <li key={name} className="grid grid-cols-[minmax(0,1fr)_auto_32px] items-center gap-x-3 gap-y-1.5">
            <span className="truncate font-medium" title={name}>{name}</span>
            {/* Stalled never counts in placement (§4.4). */}
            {column.kind === "placement" ? <span className="text-xs text-muted-foreground">No aplica</span>
              : column.stalled > 0
                ? <Figure href={drill({ kind: "candidates", params: { column_name: name, stalled: "true" } }, column.stalled)}
                  label={see(column.stalled, "candidato detenido", "candidatos detenidos", ` en ${name}`)}
                  className={cn("text-xs whitespace-nowrap", isHot ? "font-medium text-status-danger" : "text-muted-foreground")}>{plural(column.stalled, "detenido", "detenidos")}</Figure>
                : <span className="text-xs text-muted-foreground">Al día</span>}
            <Figure href={drill({ kind: "candidates", params: { column_name: name } }, column.candidates)} label={see(column.candidates, "candidato", "candidatos", ` en ${name}`)}
              className="text-right text-base font-semibold tabular-nums">{number.format(column.candidates)}</Figure>
            <span aria-hidden="true" className="col-span-3 h-2 overflow-hidden rounded-full bg-muted">
              <span className="block h-full rounded-full" style={{ width: `${max > 0 ? (column.candidates / max) * 100 : 0}%`, background: isHot ? CHART_ACCENT : COLUMN_BAR }} />
            </span>
          </li>;
        })}
        {hidden.length > 0 && <li className="text-sm text-muted-foreground">{`Y ${plural(left, "candidato", "candidatos")} en otras ${number.format(hidden.length)} columnas.`}</li>}
      </ul>}
    <FootLink href={drill({ kind: "candidates", params: { stalled: "true" } }, stalled)}>{see(stalled, "detenido", "detenidos")}</FootLink>
  </article>;
}
