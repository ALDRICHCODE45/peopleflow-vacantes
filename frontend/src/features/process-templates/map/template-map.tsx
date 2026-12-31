import { Fragment, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { Building2, CalendarDays, Globe, Plus, Undo2, UserRound, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { answersIn, asks, backOf, beforeHiring, ruleOf, WHENS, type Rule } from "../automations";
import type { Column, ColumnKey, Definition } from "../definition";
import { fits, goesBetween, goesOnLine, hanging, indexOf, loose, ownLeft, withClient, type Piece, type Tool } from "../edit";
import { columnIcon, PIECE_ICONS } from "../icons";
import type { Selection } from "../selection";
import { days, duration, MODE_NAMES, type Step } from "../walk";
import { camera, CARD_TOP, curve, hung, looseSide, measure, spread, waysBack, xOf, yOf, ZONE_TOP, zones, type Geometry } from "./geometry";
import css from "./map.module.css";
import { messageOf, pieceText } from "./words";

/** A piece on its way to the path, or a column on its way to another place. */
export type Drag = { tool: Tool; x: number; y: number; over: ColumnKey | null; gap: number | null } | { column: ColumnKey; x: number };

export type MapProps = {
  definition: Definition; selection: Selection | null; placing: Tool | null; step: Step | null; readOnly: boolean;
  /** The columns that have something to finish before saving. */
  wrong: ReadonlySet<ColumnKey>;
  /** Of one vacancy: how many people are in each column now. */
  people?: readonly number[];
  onOpen: (selection: Selection) => void; onGap: (index: number) => void;
};

const at = (x: number, y: number, more?: CSSProperties) => ({ "--x": `${x}px`, "--y": `${y}px`, ...more }) as CSSProperties;
const line = (d: string) => ({ d, style: { d: `path("${d}")` } as CSSProperties });
const ROUND = "outline-none focus-visible:pf-focus-outline";

export function TemplateMap({ size, drag, onGrab, ...props }: MapProps & { size: { width: number; height: number }; drag: Drag | null; onGrab: (event: PointerEvent, column: ColumnKey) => void }) {
  const { definition, selection, placing, step, readOnly, wrong, people, onOpen, onGap } = props, { columns } = definition;
  const g = measure(size.width, size.height, columns.length), half = g.tile / 2, tool = drag && "tool" in drag ? drag.tool : placing;
  const carried = drag && "column" in drag ? drag : null, x = (index: number) => carried?.column === columns[index].key ? carried.x : xOf(g, index), y = (index: number) => yOf(g, columns[index]);
  const seen = camera_(g, definition, selection), now = step?.column ?? -1, zone = zones(g, columns), free = loose(definition);

  const stateOf = (column: Column, index: number) => {
    const placingHere = tool !== null && !goesOnLine(tool);
    return { lit: index === now, gone: now > index, aim: placingHere && (placing ? fits(definition, tool, column) : drag !== null && "over" in drag && drag.over === column.key), dim: placingHere && !fits(definition, tool, column) };
  };
  /** While a column looks for its place, the line is only a place. */
  const ruleAt = (index: number) => tool && goesBetween(tool) ? null : ruleOf(definition, columns[index - 1]);
  /** With a column in the hand the ways back wait: they are drawn from where it is left. */
  const returning = drag && "column" in drag ? [] : columns.flatMap((column, from) => { const goal = backOf(definition, column); return goal ? [{ column, goal, from, to: indexOf(definition, goal.key), tops: [yOf(g, column) - half, yOf(g, goal) - half] as const, taken: from > 0 && ruleOf(definition, columns[from - 1]) !== null }] : []; });
  const lanes = waysBack(g, returning), backs = returning.map((way, index) => ({ ...way, ...lanes[index] }));
  const lineOn = (index: number) => step ? now === index : selection?.piece === "advance" && selection.column === columns[index - 1].key;
  const aimedAt = (index: number) => placing ? goesBetween(placing) || placing === "advance" && fits(definition, placing, columns[index - 1]) : drag !== null && "gap" in drag && drag.gap === index && (drag.tool !== "advance" || fits(definition, drag.tool, columns[index - 1]));

  return <div className={cn(css.canvas, "absolute inset-0 overflow-hidden select-none", drag && css.still)} role="group" aria-label="El camino de un candidato">
    <div className={css.world} style={seen && { transform: `translate(${seen.x}px, ${seen.y}px) scale(${seen.scale})` }}>
      <svg aria-hidden="true" className={css.lines}>
        <path {...line(`M8 ${y(0)}H${x(0) - half - 10}`)} className={cn(css.client, css.moving)} />
        <path {...line(`M${x(0) - half - 15} ${y(0) - 5}l6 5l-6 5`)} className={css.client} />
        {columns.map((column, index) => {
          const { above, below } = hanging(definition, column), cx = x(index), cy = y(index), hot = index === now && css.gone, passed = now >= index && index > 0 && css.gone;
          const hang = (pieces: Piece[], row: number, from: number, to: number) => spread(g, cx, pieces.length).map((px, place) => <path key={pieces[place]} {...line(`M${cx} ${from}C${cx} ${(from + to) / 2} ${px} ${(from + to) / 2} ${px} ${to}`)} data-row={row} className={cn(css.hang, hot)} />);
          return <Fragment key={column.key}>
            {index > 0 && <>
              <path {...line(curve(x(index - 1) + half + 5, y(index - 1), cx - half - 8, cy))} className={cn(passed)} />
              <path {...line(`M${cx - half - 14} ${cy - 5}l6 5l-6 5`)} className={cn(passed)} />
              <path {...line(`M${x(index - 1) + half} ${y(index - 1) - 4}a4 4 0 1 1 0 8a4 4 0 1 1 0 -8`)} className={cn(css.dot, passed)} /></>}
            {hang(above, g.above, cy - half - 6, g.above + 29)}
            {hang(below, g.below, cy + half + (g.small ? 42 : 48), g.below - 29)}
          </Fragment>;
        })}
        {backs.map(({ column, path, tip }) => <Fragment key={column.key}><path {...line(path)} className={cn(css.back, css.moving)} /><path {...line(tip)} className={css.back} /></Fragment>)}
        {zone.map(({ approval }) => {
          if (approval === null) return null;
          const cx = x(approval), cy = y(approval), under = CARD_TOP + g.card;
          return <Fragment key={columns[approval].key}>
            <path {...line(`M${cx - 15} ${cy - half - 6}V${under + 9}`)} className={cn(css.client, css.moving)} /><path {...line(`M${cx + 15} ${under + 6}V${cy - half - 10}`)} className={cn(css.client, css.moving)} />
            <path {...line(`M${cx - 20} ${under + 14}l5 -6l5 6`)} className={css.client} /><path {...line(`M${cx + 10} ${cy - half - 15}l5 6l5 -6`)} className={css.client} />
          </Fragment>;
        })}
      </svg>

      {zone.map(one => <div key={columns[one.from].key} className={cn(css.at, css.zone, "pointer-events-none rounded-[28px]")} style={at(one.left + one.width / 2, ZONE_TOP + one.height / 2, { width: one.width, height: one.height })}>
        <span className="absolute inset-x-0 top-2.5 text-center text-[13px] font-semibold text-primary-text">Con tu cliente</span></div>)}
      <span className={cn(css.at, "z-2 flex items-center gap-1.5 text-[13px] font-semibold whitespace-nowrap text-primary-text")} style={at(72, y(0) - 26)}><Globe aria-hidden="true" className="size-4" />Se postulan</span>
      <Row icon={<Zap aria-hidden="true" className="size-4.5 text-primary-text" />} y={g.above}>Lo hace<br />PeopleFlow</Row>
      <Row icon={<UserRound aria-hidden="true" className="size-4.5" />} y={g.below}>Lo cuidas<br />tú</Row>

      {(free.client || free.interview) && <Loose g={g} definition={definition} selection={selection} onOpen={onOpen} where={people ? "En toda la vacante" : "En todas tus vacantes"} />}

      {columns.map((column, index) => {
        const { above, below } = hanging(definition, column), { lit, gone, aim, dim } = stateOf(column, index), cx = x(index), cy = y(index), Icon = columnIcon(column), chosen = selection?.column === column.key;
        const here = zone.find(one => one.approval === index), mine = selection === null && step === null && !placing && !readOnly && index > 0 && index < columns.length - 1;
        return <Fragment key={column.key}>
          {index > 0 && <Between g={g} at={[(x(index - 1) + cx) / 2, (y(index - 1) + cy) / 2]} top={Math.min(y(index - 1), cy) - half} from={columns[index - 1]} column={column} rule={ruleAt(index)} hiring={beforeHiring(definition, columns[index - 1].key)} tool={tool} on={lineOn(index)} aimed={aimedAt(index)} hidden={readOnly || step !== null || tool !== "advance" && ownLeft(definition) === 0}
            onAdd={() => onGap(index)} onRule={() => onOpen({ piece: "advance", column: columns[index - 1].key })} />}
          <button type="button" data-open={`column:${column.key}`} data-on={aim || lit || chosen && selection.piece === "column"} aria-label={wrong.has(column.key) ? `${column.name || "Sin nombre"}, falta algo` : column.name || "Sin nombre"}
            onClick={() => onOpen({ piece: "column", column: column.key })} onPointerDown={mine ? event => onGrab(event, column.key) : undefined}
            className={cn(css.at, css.lifted, ROUND, "z-3 grid cursor-pointer touch-none place-items-center bg-card", g.small ? "size-17 rounded-[20px]" : "size-21 rounded-3xl", withClient(column) ? "bg-primary text-primary-foreground" : column.key === "placement" ? "text-status-success" : gone && "text-primary-text",
              aim && css.aim, dim && "opacity-35", lit && css.lit, carried?.column === column.key && cn(css.carried, "z-9"))} style={at(cx, cy)}>
            <Icon aria-hidden="true" strokeWidth={1.6} className={g.small ? "size-6.75" : "size-8"} />
            {wrong.has(column.key) && <span aria-hidden="true" className="absolute -top-2 -right-2 grid size-6 place-items-center rounded-full bg-status-danger text-sm font-bold text-background">!</span>}
            {!!people?.[index] && <span className="absolute -right-2.5 -bottom-2.5 grid h-6.5 min-w-6.5 place-items-center rounded-full bg-foreground px-1.5 text-[13px] font-bold text-background tabular-nums ring-3 ring-background">{people[index]}<span className="sr-only">{people[index] === 1 ? " persona ahora" : " personas ahora"}</span></span>}
          </button>
          <span aria-hidden="true" className={cn(css.at, "pointer-events-none z-3 line-clamp-2 text-center leading-tight font-semibold text-balance hyphens-auto wrap-anywhere", g.small ? "min-h-8 text-[13px]" : "min-h-9 text-sm", dim && "opacity-35")} style={at(cx, cy + half + (g.small ? 24 : 28), { width: g.pitch - 12 })}>{column.name || "Sin nombre"}</span>
          {[...above, ...below].map(piece => {
            const up = above.includes(piece), row = up ? above : below, PieceIcon = PIECE_ICONS[piece], say = (one: Piece) => pieceText(definition, column, one, row.length > 1), text = say(piece), { size: side, words, close } = hung(g, row.map(say));
            return <button key={piece} type="button" data-open={`${piece}:${column.key}`} aria-label={`${text} en ${column.name}`} onClick={() => onOpen({ piece, column: column.key })}
              className={cn(css.at, ROUND, "group z-3 block cursor-pointer rounded-2xl hover:z-5 focus-visible:z-5", dim && "opacity-35", lit && css.lit)} style={at(spread(g, cx, row.length)[row.indexOf(piece)], up ? g.above : g.below, { width: side, height: side })}>
              <span data-on={lit || chosen && selection.piece === piece} className={cn(css.lifted, "grid size-full place-items-center bg-card", side < 40 ? "rounded-xl" : "rounded-2xl", up && "bg-brand-selected text-primary-text", piece === "delivered" && css.mine)}><PieceIcon aria-hidden="true" className={side < 40 ? "size-4" : "size-5.25"} /></span>
              <span className={cn("absolute left-1/2 -translate-x-1/2 text-center leading-tight font-medium whitespace-nowrap text-muted-foreground", close ? "text-[11px]" : "text-[12.5px]", up ? "bottom-[calc(100%+8px)]" : "top-[calc(100%+8px)]",
                // The two lines of the client go behind them.
                up && column.purpose === "client_approval" && words && cn(css.tint, "rounded-sm px-1"),
                // Three together leave no room for their words: each one says its own when it is looked at.
                !words && "rounded-md bg-foreground px-1.5 py-1 text-background opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100")}>{text}</span>
            </button>;
          })}
          {here && <ClientCard g={g} definition={definition} width={here.card} at={[here.middle, CARD_TOP + g.card / 2]} column={column.key} on={step?.client === true || selection?.piece === "client" || selection?.piece === "portal"} answering={step?.client === true} onOpen={onOpen} />}
        </Fragment>;
      })}
      {backs.map(({ column, goal, said, words: [mx, my] }) => <button key={column.key} type="button" data-open={`no:${column.key}`} aria-label={`Si ${asks(column) ? "el encargado" : "tu cliente"} dice que no, regresa a ${goal.name}`} onClick={() => onOpen({ piece: answersIn(definition, column), column: column.key })}
        className={cn(css.at, ROUND, "z-4 flex cursor-pointer items-center gap-1 rounded-full bg-background px-2 py-0.5 text-[11.5px] leading-tight font-semibold whitespace-nowrap text-status-review ring-1 ring-status-review/35 after:absolute after:-inset-2 hover:ring-status-review")} style={at(mx, my)}><Undo2 aria-hidden="true" className="size-3" />{said && "Dice que no"}</button>)}
      {step && <span aria-hidden="true" className={cn(css.at, css.walker, "pointer-events-none z-8 grid size-9.5 place-items-center rounded-full bg-foreground text-[13px] font-bold text-background ring-3 ring-background")} style={at(x(now) - half + 3, y(now) - half + 3)}>RÍ</span>}
    </div>
  </div>;
}

const camera_ = (g: Geometry, definition: Definition, selection: Selection | null) => selection ? camera(g, definition, selection) : undefined;

const Row = ({ icon, y, children }: { icon: ReactNode; y: number; children: ReactNode }) =>
  <span className={cn(css.at, "z-2 flex w-29 items-center gap-2 text-[13px] leading-tight font-semibold whitespace-nowrap text-muted-foreground")} style={at(76, y)}>{icon}<span>{children}</span></span>;

/** Between two columns: what takes people from one to the other, or a place for something. A full bolt acts, an empty one asks. */
function Between({ g, at: [x, y], top, from, column, rule, hiring, tool, on, aimed, hidden, onAdd, onRule }: { g: Geometry; at: [number, number]; /** Of the higher of the two. */ top: number; from: Column; column: Column; rule: Rule | null; hiring: boolean; tool: Tool | null; on: boolean; aimed: boolean; hidden: boolean; onAdd: () => void; onRule: () => void }) {
  // With the columns close to each other the words do not fit between them, and go over them.
  const tight = g.pitch - g.tile < 64;
  const shape = cn(css.at, css.lifted, ROUND, "z-4 grid cursor-pointer place-items-center rounded-full after:absolute after:-inset-2"), over = (text: string, tone: string) => <span aria-hidden="true" className={cn(css.at, "pointer-events-none z-3 h-0", tone)} style={tight ? at(x, top - 5, { width: g.pitch - g.tile + 34 }) : at(x, y - 22, { width: g.pitch - g.tile })}><span className="absolute inset-x-0 bottom-0 text-center text-[11.5px] leading-tight font-semibold text-balance">{text}</span></span>;
  if (rule) {
    const { title, short } = WHENS[rule.when], alone = rule.mode === "auto", said = `${title}: ${alone ? "pasa solo" : "te lo propone"}`;
    return <>
      <button type="button" data-open={`advance:${from.key}`} data-on={on} onClick={onRule} aria-label={`De ${from.name} a ${column.name}. ${said}`} title={said} className={cn(shape, css.auto, "size-8", alone ? "bg-primary text-primary-foreground" : "bg-card text-primary-text")} style={at(x, y)}>
        {!alone && <span aria-hidden="true" className="absolute inset-0 rounded-full ring-2 ring-primary ring-inset" />}
        <Zap aria-hidden="true" strokeWidth={alone ? 1 : 2.2} className={cn("size-4", alone && "fill-current")} /></button>
      {over(short, "text-primary-text")}
    </>;
  }
  const line = tool === "advance", Place = line ? Zap : Plus;
  return <>
    {hiring && !(tool && goesOnLine(tool)) && <>
      <span aria-hidden="true" className={cn(css.at, css.raised, "z-3 grid size-7 place-items-center rounded-full bg-card text-muted-foreground")} style={at(x, y)}><UserRound className="size-3.75" /></span>
      {over("Tú confirmas", "text-muted-foreground")}</>}
    {!hidden && <button type="button" data-on={aimed} onClick={onAdd} aria-label={line ? `Que avance solo de ${from.name} a ${column.name}` : `Agregar una columna antes de ${column.name}`} title={line ? "Avanza solo" : "Agregar columna"} className={cn(shape, css.gap, "size-7 bg-card text-primary-text")} style={at(x, y)}><Place aria-hidden="true" strokeWidth={2.4} className="size-3.75" /></button>}
  </>;
}

function ClientCard({ g, definition, width, at: [x, y], column, on, answering, onOpen }: { g: Geometry; definition: Definition; width: number; at: [number, number]; column: ColumnKey; on: boolean; answering: boolean; onOpen: MapProps["onOpen"] }) {
  return <button type="button" data-open={`client:${column}`} data-on={on} aria-label={`Lo que recibe tu cliente: ${days(definition.client.days)} para responder`} onClick={() => onOpen({ piece: "client", column })}
    className={cn(css.at, css.lifted, ROUND, "z-3 flex cursor-pointer flex-col items-stretch overflow-hidden rounded-[20px] bg-card text-left", g.small ? "px-3 py-2.5" : "px-3.5 py-3")} style={at(x, y, { width, height: g.card })}>
    <span className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5 text-[13.5px] font-semibold whitespace-nowrap"><Building2 aria-hidden="true" className="size-4 text-primary-text" />Tu cliente</span>{width >= 256 && <span className="text-xs whitespace-nowrap text-muted-foreground">{days(definition.client.days)} para responder</span>}</span>
    <span className={cn("mt-1.5 text-[12.5px] leading-snug text-muted-foreground", g.small ? "line-clamp-1" : "line-clamp-2")}>{messageOf(definition)}</span>
    {!g.small && <span aria-hidden="true" className="mt-auto flex gap-1.5 text-xs font-semibold"><span className={cn("rounded-lg bg-primary px-2.5 py-1 text-primary-foreground", answering && "outline-3 outline-brand-selected-edge")}>Me interesa</span><span className="rounded-lg px-2.5 py-1 ring-1 ring-border ring-inset">No por ahora</span></span>}
  </button>;
}

/** Sends and interviews start with something in every vacancy, also when no column is about them. */
function Loose({ g, definition, selection, onOpen, where }: { g: Geometry; definition: Definition; selection: Selection | null; onOpen: MapProps["onOpen"]; where: string }) {
  const free = loose(definition), width = (Number(free.client) + Number(free.interview)) * 200 - 10, side = looseSide(g, definition), { client, interview } = definition;
  const card = (piece: "client" | "interview", Icon: typeof Building2, title: string, detail: string) =>
    <button type="button" data-open={`${piece}:in_process`} data-on={selection?.piece === piece || piece === "client" && selection?.piece === "portal"} onClick={() => onOpen({ piece, column: "in_process" })} className={cn(css.lifted, ROUND, "flex h-14 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-[18px] bg-card px-3 text-left")}>
      <Icon aria-hidden="true" className="size-5 shrink-0 text-primary-text" /><span className="min-w-0"><span className="block text-[13px] font-semibold">{title}</span><span className="block truncate text-xs text-muted-foreground">{detail}</span></span></button>;
  return <div role="group" aria-label={where} className={cn(css.at, "z-3 flex flex-col gap-1.5")} style={at(side === "left" ? 150 + width / 2 : g.width - 34 - width / 2, 54, { width })}>
    <span aria-hidden="true" className="text-[13px] font-semibold text-muted-foreground">{where}</span>
    <div className="flex gap-2.5">{free.client && card("client", Building2, "Envíos a tu cliente", `${days(client.days)} para responder`)}{free.interview && card("interview", CalendarDays, "Entrevistas", `${MODE_NAMES[interview.mode]}, ${interview.minutes < 60 ? `${interview.minutes} min` : duration(interview.minutes)}`)}</div>
  </div>;
}

