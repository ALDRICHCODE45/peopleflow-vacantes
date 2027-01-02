"use client";
import { Fragment, useState, type ReactNode } from "react";
import { ChevronDown, ListOrdered } from "lucide-react";
import { Table, TableBody, TableCaption, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { Figure } from "../figure";
import { number } from "../model";
import type { HrefOf } from "./column-detail";
import type { ProcessReport } from "./model";
import { days, iconOf, isLast, isSlow, limitText, people, percent, piecesOf } from "./words";

const NUMBER = "h-[50px] text-right tabular-nums whitespace-nowrap";
const HEAD = "h-11 text-xs font-medium whitespace-nowrap text-muted-foreground";
const INNER = "h-10 align-middle text-sm text-muted-foreground";

/** What opens a row: its steps and what was configured in it. */
export function Opener({ open, controls, onToggle, children }: { open: boolean; controls: string; onToggle: () => void; children: ReactNode }) {
  return <button type="button" aria-expanded={open} aria-controls={controls} onClick={onToggle} className="group/open inline-flex min-h-11 items-center gap-2.5 rounded-lg text-left font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
    {children}<span className="grid size-5 shrink-0 place-items-center rounded-full ring-1 ring-border group-hover/open:bg-muted"><ChevronDown aria-hidden="true" className={cn("size-3.5 transition-transform motion-reduce:transition-none", open && "rotate-180")} /></span>
  </button>;
}
export function useOpened() {
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) => setOpened(last => { const next = new Set(last); if (!next.delete(id)) next.add(id); return next; });
  return { opened, toggle };
}

/** The same river in numbers, with the steps of each column and what came of what was configured in it. */
export function ProcessTable({ report: { columns, total }, href }: { report: ProcessReport; href: HrefOf }) {
  const { opened, toggle } = useOpened();
  const sum = (of: (column: ProcessReport["columns"][number]) => number) => columns.reduce((all, column) => all + of(column), 0);
  const stalled = sum(column => column.stalled);
  return <div className="overflow-x-auto px-6 pt-1 pb-4">
    <Table className="text-[15px]">
      <TableCaption className="sr-only">Las columnas de tu proceso, con cuántas personas llegaron, siguieron y salieron, y cuánto tardan</TableCaption>
      <TableHeader><TableRow className="hover:bg-transparent"><TableHead scope="col" className={cn(HEAD, "pl-0")}>Columna</TableHead>
        {["Llegaron", "Siguieron", "Volvieron", "Salieron", "Tardan", "Tu límite", "Están hoy", "Detenidas"].map(name => <TableHead key={name} scope="col" className={cn(HEAD, "text-right")}>{name}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{columns.map((column, index) => {
        const Icon = iconOf(column), last = isLast(column), pieces = piecesOf(column, columns[index + 1]?.name), more = column.steps.length + pieces.length > 0, open = opened.has(column.key);
        const inside = column.steps.length + pieces.length;
        const ids = Array.from({ length: inside }, (_, at) => `${column.key}-${at}`).join(" ");
        const name = <><Icon aria-hidden="true" className="size-[18px] shrink-0 text-muted-foreground" /><span className="wrap-anywhere">{column.name}{column.retired && <span className="ml-1.5 text-[13px] font-normal text-muted-foreground">ya no está</span>}</span></>;
        const count = (what: Parameters<HrefOf>[1], value: number, label: string, className?: string) => value === 0 ? "—" : <Figure href={href(column, what)} label={`Ver ${people(value)} de ${column.name}: ${label}`} className={className}>{number.format(value)}</Figure>;
        return <Fragment key={column.key}>
          <TableRow className={cn(open && "border-b-0")}>
            <th scope="row" className="min-w-52 pr-3 text-left font-semibold">{more ? <Opener open={open} controls={ids} onToggle={() => toggle(column.key)}>{name}</Opener> : <span className="inline-flex min-h-11 items-center gap-2.5">{name}</span>}</th>
            <TableCell className={NUMBER}>{count(undefined, column.arrived, "llegaron", "font-semibold")}</TableCell>
            <TableCell className={NUMBER}>{last ? "—" : <>{count("moved_on", column.moved_on, "siguieron")}{column.moved_on > 0 && <small className="ml-1 text-[13px] text-muted-foreground">{percent(column.moved_on, column.arrived)}</small>}</>}</TableCell>
            <TableCell className={NUMBER}>{count("moved_back", column.moved_back, "volvieron a una columna anterior")}</TableCell>
            <TableCell className={NUMBER}>{count("left", column.left, "salieron")}</TableCell>
            <TableCell className={cn(NUMBER, isSlow(column) && "font-semibold text-(--hot)")}>{last || column.median_business_days === null ? "—" : days(column.median_business_days)}</TableCell>
            <TableCell className={NUMBER}>{last ? "—" : limitText(column.limit)}</TableCell>
            <TableCell className={NUMBER}>{count("here_now", column.here_now, "están hoy")}</TableCell>
            <TableCell className={NUMBER}>{count("stalled", column.stalled, "detenidas hoy", "font-semibold text-(--hot)")}</TableCell>
          </TableRow>
          {open && column.steps.map((step, at) => <TableRow key={step.name} id={`${column.key}-${at}`} className={cn("hover:bg-transparent", at < inside - 1 && "border-b-0")}>
            <th scope="row" className={cn(INNER, "pl-7 text-left font-normal")}><span className="inline-flex items-center gap-2.5"><ListOrdered aria-hidden="true" className="size-[15px] shrink-0 text-primary-text" />{step.name}</span></th>
            <TableCell className={cn(INNER, "text-right tabular-nums")}>{number.format(step.people)}</TableCell><TableCell colSpan={3} className={INNER} />
            <TableCell className={cn(INNER, "text-right whitespace-nowrap tabular-nums")}>{step.median_business_days === null ? "—" : days(step.median_business_days)}</TableCell><TableCell colSpan={3} className={INNER} />
          </TableRow>)}
          {open && pieces.map((piece, at) => <TableRow key={piece.id} id={`${column.key}-${column.steps.length + at}`} className={cn("hover:bg-transparent", column.steps.length + at < inside - 1 && "border-b-0")}>
            <th scope="row" className={cn(INNER, "pl-7 text-left font-normal")}><span className="inline-flex items-center gap-2.5"><piece.icon aria-hidden="true" className="size-[15px] shrink-0 text-primary-text" />{piece.title}</span></th>
            <TableCell colSpan={8} className={cn(INNER, "pl-6 whitespace-normal")}>{piece.rows.length ? piece.rows.map(({ label, value }, nth) => <Fragment key={label}>{nth > 0 && " · "}<b className="font-semibold text-foreground tabular-nums">{number.format(value)}</b> {label.toLowerCase()}</Fragment>) : piece.detail}</TableCell>
          </TableRow>)}
        </Fragment>;
      })}</TableBody>
      <TableFooter className="bg-transparent"><TableRow className="hover:bg-transparent">
        <th scope="row" className="h-[50px] text-left font-semibold">Todo el proceso</th>
        <TableCell className={NUMBER}>{number.format(total.people)}</TableCell>
        <TableCell className={NUMBER}>{number.format(total.hired)} <small className="text-[13px] font-normal text-muted-foreground">{total.hired === 1 ? "contratada" : "contratadas"}</small></TableCell>
        <TableCell className={NUMBER}>{number.format(sum(column => column.moved_back)) }</TableCell><TableCell className={NUMBER}>{number.format(sum(column => column.left))}</TableCell>
        <TableCell className={NUMBER}>{total.median_business_days_to_hire === null ? "—" : days(total.median_business_days_to_hire)}</TableCell><TableCell />
        <TableCell className={NUMBER}>{number.format(sum(column => isLast(column) ? 0 : column.here_now))}</TableCell><TableCell className={cn(NUMBER, stalled > 0 && "text-(--hot)")}>{number.format(stalled)}</TableCell>
      </TableRow></TableFooter>
    </Table>
  </div>;
}
