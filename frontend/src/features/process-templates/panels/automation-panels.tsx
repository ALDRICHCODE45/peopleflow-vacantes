import { useRef } from "react";
import { Inbox, ListOrdered, ShieldCheck, Undo2, Zap, type LucideIcon } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { asks, backOf, backsOf, beforeHiring, drop, dropApproval, setApproval, MAX_NOTICE, MODES, noStepOf, RECIPIENTS, ruleOf, setBack, setNoStep, setNotice, setRule, WHENS, whensOf, type Rule } from "../automations";
import type { Advance, Notice } from "../definition";
import { MAX_DAYS } from "../edit";
import { days } from "../walk";
import type { ColumnPanelProps } from "./column-panel";
import { Body, Chip, Fact, FIELD, Foot, Group, Note, Stepper, TakeAway, Wrong } from "./parts";

const MODE_ICONS: Record<Advance["mode"], LucideIcon> = { auto: Zap, propose: Inbox };

/** One of a few, each with what it means. */
function Choice<T extends string>({ label, name, items, value, onChange }: { label: string; name: string; items: { id: T; title: string; detail: string; icon?: LucideIcon }[]; value: T; onChange: (id: T) => void }) {
  return <Group title={label}><div role="radiogroup" aria-label={label} className="grid gap-2">{items.map(({ id, title, detail, icon: Icon }) => <label key={id}
    className={cn("relative flex cursor-pointer items-start gap-3 rounded-2xl px-3.5 py-3 ring-1 ring-border ring-inset hover:bg-muted has-focus-visible:pf-focus-outline", value === id && "bg-brand-selected ring-2 ring-brand-selected-edge hover:bg-brand-selected")}>
    <input type="radio" name={name} value={id} checked={value === id} onChange={() => onChange(id)} className={cn("mt-0.5 size-4.5 shrink-0 accent-primary outline-none", Icon && "sr-only")} />
    {Icon && <Icon aria-hidden="true" className={cn("mt-0.5 size-5 shrink-0 text-muted-foreground", value === id && "text-primary-text")} />}
    <span><span className="block text-[15px] leading-snug font-semibold">{title}</span><span className="mt-0.5 block text-sm leading-snug text-pretty text-muted-foreground">{detail}</span></span></label>)}</div></Group>;
}

const pairs = <T extends string, V>(of: Record<T, V>) => Object.entries(of) as [T, V][];

type No = "ask" | "step" | "back";
/** The other answer, of the client or of whoever is in charge. Nobody is discarded by it: they stay and it asks, they stay in a step, or they go back to a column. */
export function SaysNo({ definition, column, readOnly, onChange }: ColumnPanelProps) {
  const backs = backsOf(definition, column), back = backOf(definition, column), stays = noStepOf(column), chosen = useRef(false), now: No = back ? "back" : stays === null ? "ask" : "step", moment = asks(column) ? "segundos" : "minutos";
  /** What can be chosen appears below the answer: on a phone that is out of sight. Opening the panel moves nothing. */
  const show = (group: HTMLDivElement | null) => { if (group && chosen.current) { chosen.current = false; group.scrollIntoView({ block: "nearest" }); } };
  if (backs.length === 0) return null;
  if (readOnly) return <Fact label="Si dice que no">{back ? `Regresa a «${back.name}»` : stays !== null ? `Se queda en «${stays}», y se decide en la bandeja` : "Se queda, y se decide en la bandeja"}</Fact>;
  const choose = (next: No) => { chosen.current = next !== "ask"; onChange(next === "back" ? setBack(definition, column.key) : next === "step" ? setNoStep(definition, column.key) : drop(definition, "on_no", column.key)); };
  return <div className="flex flex-col gap-3">
    <Choice<No> label="Si dice que no" name="no" value={now} onChange={choose} items={[
      { id: "ask", title: "Se queda y te pregunta", detail: "Aparece en tu bandeja con su motivo", icon: Inbox },
      ...(asks(column) ? [] : [{ id: "step" as const, title: "Se queda en un paso", detail: "También te pregunta, y en tu tablero se ve en qué quedó", icon: ListOrdered }]),
      { id: "back", title: "Regresa a otra columna", detail: `En diez ${moment}. Se puede deshacer`, icon: Undo2 }]} />
    {now === "step" && <div ref={show} role="group" aria-label="En cuál paso se queda" className="flex scroll-mb-20 flex-wrap gap-2">{(column.steps ?? []).map((step, index) => <Chip key={index} on={stays === step} onClick={() => onChange(setNoStep(definition, column.key, step))}>{step || "Sin nombre"}</Chip>)}</div>}
    {now === "step" && <Note>Los pasos se escriben en «{column.name}». No se descarta a nadie.</Note>}
    {back && <div ref={show} role="group" aria-label="A cuál regresa" className="flex scroll-mb-20 flex-wrap gap-2">{backs.map(({ key, name }) => <Chip key={key} on={back.key === key} onClick={() => onChange(setBack(definition, column.key, key))}>{name || "Sin nombre"}</Chip>)}</div>}
    {back && <Note>{asks(column) ? "Con su motivo en el historial. No se descarta a nadie." : "Lleva la marca «Ya lo vio el cliente», con lo que contestó. No se descarta a nadie."}</Note>}
  </div>;
}

/** What follows their yes. It waits ten minutes, in case they change their mind. */
const YES: Record<Advance["mode"], { title: string; detail: string }> = { auto: { ...MODES.auto, detail: "En diez minutos. Se puede deshacer" }, propose: MODES.propose };

/** Somebody of the company says yes or no before they go on. One panel for everything about it, wherever it is opened from. */
export function ApprovalBody(props: ColumnPanelProps) {
  const { definition, column, readOnly, vacancy, onChange } = props;
  if (!asks(column)) return null;
  const { approval } = column, hiring = beforeHiring(definition, column.key), late = <Note>Si se tarda más, también le aparece al dueño. El silencio nunca cuenta como un sí.</Note>;
  const who = <p className="flex gap-2.5 rounded-2xl bg-muted px-3.5 py-3 text-sm leading-relaxed text-pretty"><ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-status-success" />{vacancy ? "Quién es se elige en Personas." : "Quién es lo eliges en cada vacante."} Solo ve a las personas que le mandas. Si no hay nadie, contesta el dueño.</p>;
  if (readOnly) return <Body>{who}<Fact label="Para responder tiene">{days(approval.days, true)}</Fact><Fact label="Si dice que sí">{hiring ? "Confirmas la contratación" : MODES[approval.mode].title}</Fact><SaysNo {...props} /></Body>;
  return <Body>
    {who}
    <Group title="Para responder tiene"><Stepper label="Para responder tiene" value={approval.days} min={1} max={MAX_DAYS} unit={["día hábil", "días hábiles"]} onChange={next => onChange(setApproval(definition, column.key, { days: next }))} />{late}</Group>
    {hiring ? <Group title="Si dice que sí"><Note>Te avisa. Contratar siempre lo confirmas tú.</Note></Group>
      : <Choice<Advance["mode"]> label="Si dice que sí" name="mode" value={approval.mode} onChange={mode => onChange(setApproval(definition, column.key, { mode }))} items={pairs(MODES).map(([id, words]) => ({ id, ...words, ...(id === "auto" ? { detail: "En diez segundos. Se puede deshacer" } : {}), icon: MODE_ICONS[id] }))} />}
    <SaysNo {...props} />
  </Body>;
}
export const ApprovalFoot = ({ definition, column, onChange, onClose }: ColumnPanelProps) =>
  <Foot><TakeAway onClick={() => { onChange(dropApproval(definition, column.key)); onClose(); }}>Quitar de esta columna</TakeAway></Foot>;

/** Two questions, and nothing to program: when, and what it does. */
export function AdvanceBody(props: ColumnPanelProps) {
  const { definition, column, readOnly, onChange } = props;
  if (asks(column)) return <ApprovalBody {...props} />;
  const whens = whensOf(definition, column), rule = ruleOf(definition, column) ?? { when: whens[0], mode: "propose" as const };
  if (whens.length === 0) return <Body><Note>En «{column.name}» ya no hay qué esperar. Agrégale una entrevista, una checklist o una prueba para que avance solo.</Note></Body>;
  const set = (next: Partial<Rule>) => onChange(setRule(definition, column.key, next));
  // With the client there is nothing to wait for but their answer: what follows each one.
  if (column.purpose === "client_approval") return <Body>
    {readOnly ? <Fact label="Si dice que sí">{YES[rule.mode].title}</Fact> : <Choice<Advance["mode"]> label="Si dice que sí" name="mode" value={rule.mode} onChange={mode => set({ mode })} items={pairs(YES).map(([id, words]) => ({ id, ...words, icon: MODE_ICONS[id] }))} />}
    <SaysNo {...props} />
  </Body>;
  const promise = <p className="flex gap-2.5 rounded-2xl bg-muted px-3.5 py-3 text-sm leading-relaxed text-pretty"><ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-status-success" />Quien no cumple se queda en «{column.name}». PeopleFlow nunca descarta ni contrata a nadie.</p>;
  if (readOnly) return <Body><Fact label="Cuando">{WHENS[rule.when].title}</Fact><Fact label="Entonces">{MODES[rule.mode].title}</Fact>{promise}</Body>;
  const more = [!column.checklist && column.key !== "new" && "la checklist", !column.psychometric && "la prueba"].filter(Boolean).join(" o ");
  return <Body>
    <Choice<Rule["when"]> label="Cuando" name="when" value={rule.when} onChange={when => set({ when })} items={whens.map(id => ({ id, ...WHENS[id] }))} />
    {more && <Note>Con {more} en esta columna tendrías más opciones.</Note>}
    <Choice<Advance["mode"]> label="Entonces" name="mode" value={rule.mode} onChange={mode => set({ mode })} items={pairs(MODES).map(([id, words]) => ({ id, ...words, icon: MODE_ICONS[id] }))} />
    {promise}
  </Body>;
}

export function NoticeBody({ definition, column, problems, readOnly, onChange }: ColumnPanelProps) {
  const notice = column.notice ?? { to: "responsible" as const, text: "" }, set = (next: Partial<Notice>) => onChange(setNotice(definition, column.key, next));
  const wrong = problems.find(problem => problem.piece === "notice" && problem.column === column.key)?.text;
  if (readOnly) return <Body><Fact label="A quién">{RECIPIENTS[notice.to]}</Fact><Fact label="Qué le toca hacer">{notice.text}</Fact></Body>;
  return <Body>
    <Group title="A quién"><div className="flex flex-wrap gap-2">{pairs(RECIPIENTS).map(([to, name]) => <Chip key={to} on={notice.to === to} onClick={() => set({ to })}>{name}</Chip>)}</div></Group>
    <div className="flex flex-col gap-2">
      <label htmlFor="notice-text" className="text-[15px] font-semibold">Qué le toca hacer</label>
      <Textarea id="notice-text" rows={2} maxLength={MAX_NOTICE} value={notice.text} aria-invalid={!!wrong} aria-describedby={wrong ? "notice-wrong" : undefined} onChange={event => set({ text: event.target.value.replace(/\n/g, " ") })} className={cn(FIELD, "min-h-18 py-3 leading-relaxed")} />
      {wrong && <Wrong id="notice-wrong">{wrong}</Wrong>}
    </div>
    <Note>Aparece en su bandeja hasta que alguien lo da por hecho. Si llegan varios juntos, es un solo aviso.</Note>
  </Body>;
}
