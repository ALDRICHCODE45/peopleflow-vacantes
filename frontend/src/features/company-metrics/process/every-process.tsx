"use client";
import { Fragment } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { STACKED_CELL, STACKED_ROW, STACKED_TABLE, STACKED_TITLE } from "@/components/data-table/stacked-table";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { Figure } from "../figure";
import { number, plural } from "../model";
import type { HrefOf } from "./column-detail";
import type { ProcessFigure, ProcessReport } from "./model";
import { Opener, useOpened } from "./process-table";
import { WITHOUT_TEMPLATE } from "./query";
import { days, people, percent, processName } from "./words";

const NUMBER = "h-[50px] text-right tabular-nums whitespace-nowrap";
const HEAD = "h-11 text-xs font-medium whitespace-nowrap text-muted-foreground";
const Heads = ({ names, left = [] }: { names: string[]; left?: string[] }) => <TableHeader><TableRow className="hover:bg-transparent">{names.map((name, index) => <TableHead key={name} scope="col" className={cn(HEAD, index === 0 ? "pl-0" : left.includes(name) ? "pl-8" : "text-right")}>{name}</TableHead>)}</TableRow></TableHeader>;

/** When vacancies follow different processes: each one with its figures, and then every column by its name, so the same one can be compared. */
export function EveryProcess({ report, href, processHref }: { report: ProcessReport; href: HrefOf; processHref: (template: string) => string }) {
  return <>
    <Card className="gap-0 px-6 pt-3 pb-3"><Processes processes={report.processes} processHref={processHref} /></Card>
    <section aria-labelledby="every-column" className="flex min-w-0 flex-col gap-3">
      <div><h3 id="every-column" className="text-lg font-semibold tracking-tight">Todas tus columnas</h3>
        <p className="text-sm text-muted-foreground">Las que se llaman igual se suman, aunque estén en procesos distintos. Ábrelas para compararlas.</p></div>
      <Card className="gap-0 px-6 pt-3 pb-3"><Columns report={report} href={href} /></Card>
    </section>
  </>;
}

function Processes({ processes, processHref }: { processes: ProcessFigure[]; processHref: (template: string) => string }) {
  return <Table className={cn(STACKED_TABLE, "text-[15px]")}>
    <TableCaption className="sr-only">Tus procesos, con sus personas, sus contratadas y dónde se detienen</TableCaption>
    <Heads names={["Proceso", "Vacantes", "Personas", "Contratadas", "De principio a fin", "Donde más se detienen"]} left={["Donde más se detienen"]} />
    <TableBody>{processes.map(process => <TableRow key={process.template_id ?? WITHOUT_TEMPLATE} className={STACKED_ROW}>
      <th scope="row" className={cn("text-left", STACKED_TITLE)}><Link href={processHref(process.template_id ?? WITHOUT_TEMPLATE)} className="inline-flex min-h-11 items-center gap-1 rounded-lg font-semibold outline-none hover:text-primary-text hover:underline focus-visible:ring-2 focus-visible:ring-ring">
        <span className="wrap-anywhere">{processName(process)}</span><ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /></Link></th>
      <TableCell data-label="Vacantes" className={cn(NUMBER, STACKED_CELL)}>{number.format(process.vacancies)}</TableCell>
      <TableCell data-label="Personas" className={cn(NUMBER, "font-semibold", STACKED_CELL)}>{number.format(process.people)}</TableCell>
      <TableCell data-label="Contratadas" className={cn(NUMBER, STACKED_CELL)}>{number.format(process.hired)}{process.hired > 0 && <small className="ml-1 text-[13px] text-muted-foreground">{percent(process.hired, process.people)}</small>}</TableCell>
      <TableCell data-label="De principio a fin" className={cn(NUMBER, STACKED_CELL)}>{process.median_business_days_to_hire === null ? "—" : days(process.median_business_days_to_hire)}</TableCell>
      <TableCell data-label="Donde más se detienen" className={cn("pl-8 whitespace-nowrap max-md:col-span-2", STACKED_CELL)}>{process.slowest ? <><b className="font-semibold text-(--hot)">{process.slowest.name}</b><small className="ml-1.5 text-[13px] text-muted-foreground">{`${days(process.slowest.median_business_days)}, límite ${process.slowest.limit}`}</small></> : <span className="text-muted-foreground">En ninguna</span>}</TableCell>
    </TableRow>)}</TableBody>
  </Table>;
}

function Columns({ report: { columns }, href }: { report: ProcessReport; href: HrefOf }) {
  const { opened, toggle } = useOpened();
  const most = Math.max(1, ...columns.map(column => column.arrived)), used = columns.filter(column => column.arrived + column.here_now > 0), unused = columns.filter(column => !used.includes(column));
  return <><Table className={cn(STACKED_TABLE, "text-[15px]")}>
    <TableCaption className="sr-only">Todas tus columnas por su nombre, con las personas que llegaron y cuánto tardan</TableCaption>
    <Heads names={["Columna", "Llegaron", "Tardan", "Están hoy", "Detenidas"]} />
    <TableBody>{used.map(column => {
      const open = opened.has(column.key), several = column.processes.length > 1;
      const name = <span className="wrap-anywhere">{column.name}<small className="ml-2 text-[13px] font-normal text-muted-foreground">{column.processes.length ? `en ${plural(column.processes.length, "proceso", "procesos")}` : "nadie llegó"}</small></span>;
      const count = (what: Parameters<HrefOf>[1], value: number, label: string, className?: string) => value === 0 ? "—" : <Figure href={href(column, what)} label={`Ver ${people(value)} de ${column.name}: ${label}`} className={className}>{number.format(value)}</Figure>;
      return <Fragment key={column.key}>
        <TableRow className={cn(STACKED_ROW, open && "border-b-0")}>
          <th scope="row" className={cn("text-left", STACKED_TITLE)}>{several ? <Opener open={open} controls={column.processes.map((_, at) => `${column.key}-${at}`).join(" ")} onToggle={() => toggle(column.key)}>{name}</Opener> : <span className="inline-flex min-h-11 items-center font-semibold">{name}</span>}</th>
          <TableCell data-label="Llegaron" className={cn(NUMBER, STACKED_CELL)}><span aria-hidden="true" className="mr-3 inline-block h-2 w-28 overflow-hidden rounded-full bg-muted align-middle max-md:hidden"><span className="pf-fill block h-full rounded-full bg-primary/60" style={{ width: `${column.arrived / most * 100}%` }} /></span>
            <span className="inline-block min-w-9 max-md:min-w-0">{count(undefined, column.arrived, "llegaron", "font-semibold")}</span></TableCell>
          <TableCell data-label="Tardan" className={cn(NUMBER, STACKED_CELL)}>{column.median_business_days === null || column.kind === "placement" ? "—" : days(column.median_business_days)}</TableCell>
          <TableCell data-label="Están hoy" className={cn(NUMBER, STACKED_CELL)}>{count("here_now", column.here_now, "están hoy")}</TableCell>
          <TableCell data-label="Detenidas" className={cn(NUMBER, STACKED_CELL)}>{count("stalled", column.stalled, "detenidas hoy", "font-semibold text-(--hot)")}</TableCell>
        </TableRow>
        {open && column.processes.map((process, at) => <TableRow key={process.template_id ?? WITHOUT_TEMPLATE} id={`${column.key}-${at}`} className={cn("text-sm text-muted-foreground hover:bg-transparent", at < column.processes.length - 1 && "border-b-0", STACKED_ROW, "max-md:py-2")}>
          <th scope="row" className={cn("h-10 pl-7 text-left font-normal", STACKED_TITLE, "max-md:pl-4")}>{processName(process)}</th>
          <TableCell data-label="Llegaron" className={cn("h-10 text-right tabular-nums", STACKED_CELL, "max-md:pl-4")}>{number.format(process.arrived)}</TableCell>
          <TableCell data-label="Tardan" className={cn("h-10 text-right whitespace-nowrap tabular-nums", STACKED_CELL, process.median_business_days !== null && column.median_business_days !== null && process.median_business_days > column.median_business_days && "font-semibold text-(--hot)")}>{process.median_business_days === null ? "—" : days(process.median_business_days)}</TableCell>
          <TableCell colSpan={2} className="max-md:hidden" />
        </TableRow>)}
      </Fragment>;
    })}</TableBody>
  </Table>
  {unused.length > 0 && <p className="border-t py-3 text-sm text-pretty text-muted-foreground"><b className="font-medium text-foreground">{used.length ? "En las demás no llegó nadie" : "Nadie llegó a tus columnas"}:</b> {unused.map(column => column.name).join(", ")}.</p>}</>;
}
