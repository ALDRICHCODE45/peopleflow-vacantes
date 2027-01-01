import { useEffect, useRef } from "react";
import { Building2, CalendarDays, ListOrdered, Plus, Undo2, UserRound, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { answersIn, asks, backOf, beforeHiring, noStepOf, ruleOf, WHENS } from "../automations";
import { hanging, loose, ownLeft, stepsOf, withClient } from "../edit";
import { columnIcon, PIECE_ICONS } from "../icons";
import { days, duration, MODE_NAMES } from "../walk";
import css from "./map.module.css";
import type { MapProps } from "./template-map";
import { messageOf, pieceText } from "./words";

/** «Ya las pedí, Respondió una y 2 más». */
const namesOf = (steps: readonly string[]) => steps.length > 3 ? `${steps.slice(0, 2).join(", ")} y ${steps.length - 2} más` : steps.map(step => step || "Sin nombre").join(", ");
const TOUCH = "outline-none focus-visible:pf-focus-outline";
const PILL = cn(TOUCH, "inline-flex min-h-11 items-center gap-2 rounded-2xl bg-card pr-3.5 pl-2 text-sm font-medium ring-1 ring-border");

/** On a phone the path goes down, and each thing is beside its column. It is adjusted by tapping. */
export function PathList({ definition, step, readOnly, wrong, people, onOpen, onGap }: Omit<MapProps, "selection" | "placing">) {
  const { columns, client, interview } = definition, now = step?.column ?? -1, root = useRef<HTMLOListElement>(null), free = loose(definition);
  useEffect(() => {
    if (now >= 0) root.current?.children[now]?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [now]);
  return <div className="px-4 pt-4.5 pb-7">
    <ol ref={root} aria-label="El camino de un candidato" className="grid">{columns.map((column, index) => {
      const Icon = columnIcon(column), theirs = withClient(column), { above, below } = hanging(definition, column), bad = wrong.has(column.key), open = () => onOpen({ piece: "column", column: column.key });
      const starts = theirs && !(index > 0 && withClient(columns[index - 1])), ends = theirs && !(index + 1 < columns.length && withClient(columns[index + 1])), rule = ruleOf(definition, column), hiring = beforeHiring(definition, column.key), back = backOf(definition, column), stays = noStepOf(column);
      return <li key={column.key} data-gone={now > index} className={cn(css.stop, "relative grid grid-cols-[3.75rem_minmax(0,1fr)] gap-x-3.5 px-2.5 pb-6.5", theirs && css.tint, theirs && "pt-3", starts && "rounded-t-[22px]", ends && "mb-4.5 rounded-b-[22px]")}>
        <button type="button" data-open={`column:${column.key}`} data-on={now === index} aria-label={`Cambiar ${column.name || "la columna sin nombre"}${bad ? ", falta algo" : ""}`} onClick={open}
          className={cn(css.lifted, TOUCH, "relative z-1 grid size-15 place-items-center rounded-[19px] bg-card", theirs ? "bg-primary text-primary-foreground" : column.key === "placement" && "text-status-success", now === index && css.lit)}>
          <Icon aria-hidden="true" strokeWidth={1.6} className="size-6.25" />
          {now === index && <span aria-hidden="true" className="absolute -top-2.5 -right-2.5 grid size-8 place-items-center rounded-full bg-foreground text-xs font-bold text-background ring-3 ring-background">RÍ</span>}
          {bad && <span aria-hidden="true" className="absolute -top-2 -right-2 grid size-6 place-items-center rounded-full bg-status-danger text-sm font-bold text-background">!</span>}
          {!!people?.[index] && <span className="absolute -top-2 -right-2 grid h-6.5 min-w-6.5 place-items-center rounded-full bg-foreground px-1.5 text-[13px] font-bold text-background tabular-nums ring-3 ring-background">{people[index]}<span className="sr-only">{people[index] === 1 ? " persona ahora" : " personas ahora"}</span></span>}
        </button>
        <div className="min-w-0">
          <button type="button" tabIndex={-1} aria-hidden="true" onClick={open} className="flex min-h-15 w-full items-center text-left text-base leading-tight font-semibold wrap-anywhere">{column.name || "Sin nombre"}</button>
          {column.purpose === "client_approval" && <button type="button" data-open={`client:${column.key}`} data-on={step?.client === true && now === index} aria-label={`Lo que recibe tu cliente: ${days(client.days)} para responder`} onClick={() => onOpen({ piece: "client", column: column.key })} className={cn(css.lifted, TOUCH, "mb-2.5 flex w-full flex-col gap-1.5 rounded-[20px] bg-card px-3.5 py-3 text-left")}>
            <span className="flex flex-wrap items-center justify-between gap-x-2"><span className="flex items-center gap-1.5 text-[14.5px] font-semibold"><Building2 aria-hidden="true" className="size-4 text-primary-text" />Tu cliente</span><span className="text-[13px] text-muted-foreground">{days(client.days)} para responder</span></span>
            <span className="line-clamp-2 text-sm leading-snug text-muted-foreground">{messageOf(definition)}</span></button>}
          {(above.length + below.length > 0 || rule || hiring || back || stays !== null) && <div className="flex flex-wrap gap-2">
            {[...above, ...below].map(piece => { const PieceIcon = PIECE_ICONS[piece], text = piece === "substates" ? namesOf(stepsOf(column)) : pieceText(definition, column, piece); return <button key={piece} type="button" data-open={`${piece}:${column.key}`} aria-label={`${text} en ${column.name}`} onClick={() => onOpen({ piece, column: column.key })} className={cn(PILL, "max-w-full text-left")}>
              <span aria-hidden="true" className={cn("grid size-7 place-items-center rounded-[9px]", above.includes(piece) && "bg-brand-selected text-primary-text", piece === "delivered" && css.mine)}><PieceIcon className="size-4.25" /></span>{text}</button>; })}
            {rule && <button type="button" data-open={`advance:${column.key}`} onClick={() => onOpen({ piece: "advance", column: column.key })} className={cn(TOUCH, "flex min-h-11 w-full items-start gap-2.5 rounded-xl py-2.5 text-left text-sm leading-snug font-medium")}>
              <Zap aria-hidden="true" strokeWidth={rule.mode === "auto" ? 1 : 2} className={cn("size-4.5 shrink-0 text-primary-text", rule.mode === "auto" && "fill-current")} /><span>{WHENS[rule.when].title}: {rule.mode === "auto" ? "pasa solo" : "te lo propone"}</span></button>}
            {stays !== null && <button type="button" data-open={`no:${column.key}`} onClick={() => onOpen({ piece: answersIn(definition, column), column: column.key })} className={cn(TOUCH, "flex min-h-11 w-full items-start gap-2.5 rounded-xl py-2.5 text-left text-sm leading-snug font-medium")}>
              <ListOrdered aria-hidden="true" className="size-4.5 shrink-0 text-status-review" /><span>Tu cliente dice que no: se queda en «{stays}»</span></button>}
            {back && <button type="button" data-open={`no:${column.key}`} onClick={() => onOpen({ piece: answersIn(definition, column), column: column.key })} className={cn(TOUCH, "flex min-h-11 w-full items-start gap-2.5 rounded-xl py-2.5 text-left text-sm leading-snug font-medium")}>
              <Undo2 aria-hidden="true" className="size-4.5 shrink-0 text-status-review" /><span>{asks(column) ? "El encargado" : "Tu cliente"} dice que no: regresa a «{back.name}»</span></button>}
            {hiring && <span className="flex min-h-11 w-full items-center gap-2.5 text-sm font-medium text-muted-foreground"><UserRound aria-hidden="true" className="size-4.5" />Contratar lo confirmas tú</span>}
          </div>}
        </div>
      </li>;
    })}</ol>
    {!readOnly && step === null && ownLeft(definition) > 0 && <Button type="button" variant="outline" className="h-12 w-full rounded-2xl text-[15px]" onClick={() => onGap(columns.length - 1)}><Plus aria-hidden="true" />Agregar columna</Button>}
    {(free.client || free.interview) && <section aria-labelledby="every-vacancy" className="mt-7 flex flex-col gap-2.5"><h2 id="every-vacancy" className="text-[15px] font-semibold">{people ? "En toda la vacante" : "En todas tus vacantes"}</h2>
      {free.client && <Everywhere icon={Building2} title="Envíos a tu cliente" detail={`${days(client.days)} para responder`} open="client" onOpen={onOpen} />}
      {free.interview && <Everywhere icon={CalendarDays} title="Entrevistas" detail={`${MODE_NAMES[interview.mode]}, ${duration(interview.minutes)}`} open="interview" onOpen={onOpen} />}
    </section>}
  </div>;
}

const Everywhere = ({ icon: Icon, title, detail, open, onOpen }: { icon: typeof Building2; title: string; detail: string; open: "client" | "interview"; onOpen: MapProps["onOpen"] }) =>
  <button type="button" data-open={`${open}:in_process`} onClick={() => onOpen({ piece: open, column: "in_process" })} className={cn(css.lifted, TOUCH, "flex min-h-16 items-center gap-3 rounded-[20px] bg-card px-3.5 py-2.5 text-left")}>
    <Icon aria-hidden="true" className="size-5.5 shrink-0 text-primary-text" /><span><span className="block text-[15px] font-semibold">{title}</span><span className="block text-sm text-muted-foreground">{detail}</span></span></button>;
