"use client";
import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronRight } from "lucide-react";
import { useSettle } from "@/components/motion/settle";
import { cn } from "@/lib/utils";
import { number } from "../model";
import { days } from "../process/words";
import { Box, LINK } from "../report-parts";
import { clientKey, type ClientFigure } from "./model";
import { firstOf, MOST, nameOf, percent } from "./words";

type Column = { id: string; label: string; of: (client: ClientFigure) => number | null; show?: (value: number) => string; answers?: true };
const COLUMNS: Column[] = [
  { id: "asked", label: "Vacantes", of: one => one.asked }, { id: "open", label: "Abiertas hoy", of: one => one.open_now }, { id: "deliver", label: "Le entregas en", of: one => one.delivery.median_business_days, show: days },
  { id: "answer", label: "Contesta en", of: one => one.answers?.median_business_days ?? null, show: days, answers: true }, { id: "yes", label: "Dice que sí", of: one => one.answers ? percent(one.answers.yes, one.answers.total) : null, show: value => `${value}%`, answers: true },
  { id: "hired", label: "Contratados", of: one => one.hired }, { id: "left", label: "No se quedaron", of: one => one.left },
];
const CELL = "h-[50px] border-t px-2.5 text-right whitespace-nowrap", FIRST = "sticky left-0 z-[1] max-w-52 min-w-32 bg-card @2xl/main:min-w-40 pl-3 text-left";

/** Everybody side by side, by whatever column is touched. Who has nothing to say in it goes last. */
export function Comparison({ clients, answering }: { clients: readonly ClientFigure[]; answering: boolean }) {
  const [{ by, up }, setSort] = useState({ by: "asked", up: false }), [whole, setWhole] = useState(false);
  const columns = COLUMNS.filter(column => answering || !column.answers), { of } = columns.find(({ id }) => id === by) ?? columns[0];
  const sorted = [...clients].sort((one, other) => { const a = of(one), b = of(other); return a === null || b === null ? Number(a === null) - Number(b === null) : up ? a - b : b - a; }), shown = firstOf(sorted, whole, MOST);
  const rows = useRef<HTMLTableSectionElement>(null);
  useSettle(rows);
  return <Box title="Uno junto a otro" caption="Toca una columna para ordenar por ella.">
    <div role="region" aria-label="Uno junto a otro" tabIndex={0} className="-mx-3 overflow-x-auto rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"><table className="w-full border-collapse text-[15px] tabular-nums">
      <thead><tr className="align-bottom text-[13px] text-muted-foreground"><th scope="col" className={cn(FIRST, "pb-3 font-medium")}>Cliente o área</th>{columns.map(({ id, label }) => { const on = id === by, Arrow = up ? ArrowUp : ArrowDown; return <th key={id} scope="col" aria-sort={on ? up ? "ascending" : "descending" : "none"} className="max-w-28 px-1 text-right font-medium">
        <button type="button" onClick={() => setSort({ by: id, up: on && !up })} className={cn("inline-flex min-h-11 items-center justify-end gap-1 rounded-lg px-1.5 text-right leading-tight outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring", on && "font-semibold text-primary-text hover:text-primary-text")}>{label}{on && <Arrow aria-hidden="true" className="size-3.5 shrink-0" />}</button></th>; })}</tr></thead>
      <tbody ref={rows}>{shown.map(client => <tr key={clientKey(client)} data-settle={clientKey(client)}><th scope="row" className={cn(CELL, FIRST, "font-semibold whitespace-normal wrap-anywhere")}>{nameOf(client)}</th>{columns.map(({ id, of: value, show }) => { const figure = value(client); return <td key={id} className={cn(CELL, id === by && "font-semibold", (figure === null || (figure === 0 && !show)) && "font-normal text-muted-foreground")}>{figure === null ? "—" : show ? show(figure) : number.format(figure)}</td>; })}</tr>)}</tbody>
    </table></div>
    {sorted.length > shown.length && <button type="button" className={cn(LINK, "self-start")} onClick={() => setWhole(true)}>Ver los {sorted.length}<ChevronRight aria-hidden="true" className="size-4" /></button>}
  </Box>;
}
