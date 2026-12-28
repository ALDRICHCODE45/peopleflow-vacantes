import { Inbox, ShieldCheck, Zap, type LucideIcon } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { MAX_NOTICE, MODES, RECIPIENTS, ruleOf, setNotice, setRule, WHENS, whensOf, type Rule } from "../automations";
import type { Advance, Notice } from "../definition";
import type { ColumnPanelProps } from "./column-panel";
import { Body, Chip, Fact, FIELD, Group, Note, Wrong } from "./parts";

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

/** Two questions, and nothing to program: when, and what it does. */
export function AdvanceBody({ definition, column, readOnly, onChange }: ColumnPanelProps) {
  const whens = whensOf(definition, column), rule = ruleOf(definition, column) ?? { when: whens[0], mode: "propose" as const };
  if (whens.length === 0) return <Body><Note>En «{column.name}» ya no hay qué esperar. Agrégale una checklist o una prueba para que avance solo.</Note></Body>;
  const set = (next: Partial<Rule>) => onChange(setRule(definition, column.key, next));
  const promise = <p className="flex gap-2.5 rounded-2xl bg-muted px-3.5 py-3 text-sm leading-relaxed text-pretty"><ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-status-success" />Quien no cumple se queda en «{column.name}». PeopleFlow nunca descarta ni contrata a nadie.</p>;
  if (readOnly) return <Body><Fact label="Cuando">{WHENS[rule.when].title}</Fact><Fact label="Entonces">{MODES[rule.mode].title}</Fact>{promise}</Body>;
  const more = [!column.checklist && column.key !== "new" && "la checklist", !column.psychometric && "la prueba"].filter(Boolean).join(" o ");
  return <Body>
    <Choice<Rule["when"]> label="Cuando" name="when" value={rule.when} onChange={when => set({ when })} items={whens.map(id => ({ id, ...WHENS[id] }))} />
    {more && column.purpose !== "client_approval" && <Note>Con {more} en esta columna tendrías más opciones.</Note>}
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
