import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, ChevronRight, ChevronUp, Minus, Plus, X, type LucideIcon } from "lucide-react";
import { useSettle } from "@/components/motion/settle";
import { Mark } from "@/components/motion/mark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

/** The pieces every panel of a template is made of. */
export const FIELD = "rounded-xl bg-input/55 px-3.5 text-base lg:text-[15px]";
const ICON_BUTTON = "size-10 rounded-xl text-muted-foreground hover:text-foreground pointer-coarse:size-11";

export const Body = ({ children }: { children: ReactNode }) => <div className="flex flex-col gap-6 px-4.5 pt-4 pb-6">{children}</div>;
export const Note = ({ children }: { children: ReactNode }) => <p className="text-sm leading-relaxed text-pretty text-muted-foreground">{children}</p>;
export const Wrong = ({ id, children }: { id?: string; children: ReactNode }) => <p id={id} role="alert" className="text-sm font-medium text-pretty text-status-danger">{children}</p>;

export function Group({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return <section aria-labelledby={id} className="flex flex-col gap-2.5"><h3 id={id} className="text-sm font-semibold text-muted-foreground">{title}</h3>{children}</section>;
}

/** What a recruiter reads instead of a control. */
export const Fact = ({ label, children }: { label: string; children: ReactNode }) =>
  <div className="flex flex-col gap-0.5"><p className="text-sm font-semibold text-muted-foreground">{label}</p><div className="text-[15px] leading-relaxed whitespace-pre-wrap wrap-anywhere">{children}</div></div>;

export function Toggle({ label, detail, checked, onChange, children }: { label: string; detail: string; checked: boolean; onChange: (on: boolean) => void; /** What appears with it. */ children?: ReactNode }) {
  const id = useId();
  return <div className="flex flex-col gap-2.5">
    <div className="flex min-h-12 items-center gap-3">
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer"><span id={`${id}-label`} className="block text-[15px] font-medium">{label}</span><span id={`${id}-detail`} className="block text-sm text-pretty text-muted-foreground">{detail}</span></label>
      <Switch id={id} aria-labelledby={`${id}-label`} aria-describedby={`${id}-detail`} checked={checked} onCheckedChange={onChange} />
    </div>
    {checked && children}
  </div>;
}

export const Chip = ({ on, icon: Icon, children, onClick }: { on: boolean; icon?: LucideIcon; children: ReactNode; onClick: () => void }) =>
  <button type="button" aria-pressed={on} onClick={onClick}
    className={cn("inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3.5 text-left text-sm font-medium ring-1 ring-border outline-none ring-inset hover:bg-muted focus-visible:pf-focus-outline pointer-coarse:min-h-11 [&>svg]:size-4 [&>svg]:shrink-0", on && "bg-brand-selected font-semibold text-brand-selected-foreground ring-brand-selected-edge hover:bg-brand-selected")}>
    {Icon ? <Icon aria-hidden="true" /> : on && <Check aria-hidden="true" strokeWidth={2.6} />}{children}
  </button>;

/** Opens another panel from this one. */
export const Go = ({ icon: Icon, label, value, onClick }: { icon: LucideIcon; label: string; value: string; onClick: () => void }) =>
  <button type="button" onClick={onClick} className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-3.5 py-2 text-left ring-1 ring-border outline-none ring-inset hover:bg-muted focus-visible:pf-focus-outline">
    <Icon aria-hidden="true" className="size-5 shrink-0 text-primary-text" />
    <span className="min-w-0 flex-1"><span className="block text-[15px] font-medium">{label}</span><span className="block text-sm text-muted-foreground">{value}</span></span>
    <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
  </button>;

/** A number that can be written, or changed one by one. It never leaves its limits: what is odd waits until the field is left. */
export function Stepper({ label, value, min, max, unit, onChange }: { label: string; value: number; min: number; max: number; unit: [one: string, more: string]; onChange: (value: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const button = "size-10.5 shrink-0 rounded-xl bg-card shadow-xs pointer-coarse:size-11";
  const inside = (raw: string) => /^\d+$/.test(raw) && Number(raw) >= min && Number(raw) <= max;
  const leave = () => {
    if (text !== null && /^\d+$/.test(text)) onChange(Math.min(max, Math.max(min, Number(text))));
    setText(null);
  };
  return <div role="group" aria-label={label} className="flex w-fit items-center gap-1 rounded-2xl bg-muted p-1.5">
    <Button type="button" variant="ghost" aria-label="Menos" disabled={value <= min} className={button} onClick={() => { setText(null); onChange(Math.max(min, value - 1)); }}><Minus aria-hidden="true" /></Button>
    <label className="flex min-h-10 min-w-34 cursor-text items-center justify-center px-1"><span className="flex items-baseline gap-1.5">
      <input inputMode="numeric" autoComplete="off" aria-label={`${label}, en ${unit[1]}`} value={text ?? value} maxLength={String(max).length + 1}
        onChange={event => { setText(event.target.value); if (inside(event.target.value)) onChange(Number(event.target.value)); }} onBlur={leave}
        onKeyDown={event => { if (event.key === "Enter") leave(); if (event.key === "ArrowUp" && value < max) { event.preventDefault(); setText(null); onChange(value + 1); } if (event.key === "ArrowDown" && value > min) { event.preventDefault(); setText(null); onChange(value - 1); } }}
        style={{ width: `${Math.max(2, String(text ?? value).length) + 0.8}ch` }} className="rounded-md bg-transparent text-center text-xl font-semibold tabular-nums outline-none focus-visible:pf-focus-outline" />
      <span className="text-[15px]">{value === 1 ? unit[0] : unit[1]}</span>
    </span></label>
    <Button type="button" variant="ghost" aria-label="Más" disabled={value >= max} className={button} onClick={() => { setText(null); onChange(Math.min(max, value + 1)); }}><Plus aria-hidden="true" /></Button>
  </div>;
}

/** Says how much is left only when it is about to end. */
export function Message({ label, hint, value, max, rows = 4, placeholder, onChange }: { label: string; hint?: string; value: string | null; max: number; rows?: number; placeholder?: string; onChange: (value: string | null) => void }) {
  const id = useId(), left = max - (value?.length ?? 0);
  return <div className="flex flex-col gap-2">
    <label htmlFor={id} className="text-[15px] font-semibold">{label}</label>
    <Textarea id={id} rows={rows} maxLength={max} value={value ?? ""} placeholder={placeholder} aria-describedby={hint ? `${id}-hint` : undefined} onChange={event => onChange(event.target.value || null)} className={cn(FIELD, "min-h-24 py-3 leading-relaxed")} />
    {hint && <p id={`${id}-hint`} className="text-sm text-pretty text-muted-foreground">{hint}</p>}
    {left < 100 && <p role="status" className="text-sm text-muted-foreground">{left === 1 ? "Queda 1 letra" : `Quedan ${left} letras`}</p>}
  </div>;
}

/** One line that grows instead of hiding what it says. */
export const Line = ({ boxed, label, placeholder, value, max, invalid, describedBy, onChange }: { /** It looks like a field, where it is one among others. */ boxed?: boolean; label: string; placeholder?: string; value: string; max: number; invalid?: boolean; describedBy?: string; onChange: (value: string) => void }) =>
  <Textarea rows={1} aria-label={label} placeholder={placeholder} value={value} maxLength={max} aria-invalid={invalid} aria-describedby={describedBy} onChange={event => onChange(event.target.value.replace(/\n/g, " "))}
    onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }}
    className={cn("field-sizing-content min-h-10 resize-none py-2 text-base leading-snug shadow-none aria-invalid:border-status-danger lg:text-[15px]", boxed ? "rounded-xl border-transparent bg-input/55 px-3" : "rounded-lg border-transparent bg-transparent px-2 font-medium hover:bg-muted focus-visible:bg-transparent")} />;

type ListProps<T> = {
  items: T[]; idOf: (item: T, index: number) => string; nameOf: (item: T) => string;
  row: (item: T, index: number, change: (next: T) => void) => ReactNode;
  /** Each one is only a name: it takes one line. */
  line?: boolean;
  /** What goes under the row, beside its buttons. */
  meta?: (item: T, index: number, change: (next: T) => void) => ReactNode;
  /** What else goes away with it, asked before. */
  warn?: (item: T) => string | null;
  wrongOf?: (item: T) => string | undefined;
  onChange: (items: T[]) => void; onRemove?: (item: T, index: number) => void;
  numbered?: boolean; limit: number; empty: string;
  add: { label: string; max: number; make: (text: string) => T; /** What was just added, for a list that opens it. */ added?: (item: T) => void };
  /** Each one is a card that says what matters, and only one is open to be changed. */
  fold?: { noun: string; open: string | null; onOpen: (id: string | null) => void; titleOf: (item: T) => string; detailOf: (item: T) => string };
  children?: ReactNode;
};

/** A list that is written, ordered and shortened in its place. The focus stays in the row that moved, or goes to the one that took its place. */
export function ListEditor<T>({ items, idOf, nameOf, row, meta, warn, wrongOf, onChange, onRemove, numbered, line, limit, empty, add, fold, children }: ListProps<T>) {
  const list = useId();
  const root = useRef<HTMLDivElement>(null), next = useRef<{ row: number; does: "up" | "down" | "remove" } | null>(null);
  useSettle(root);
  const [asking, setAsking] = useState<string | null>(null);
  useEffect(() => {
    const goal = next.current;
    if (!goal || !root.current) return;
    next.current = null;
    const buttons = [...root.current.querySelectorAll<HTMLButtonElement>(`[data-row="${Math.min(goal.row, items.length - 1)}"] [data-does]:not(:disabled)`)];
    (buttons.find(button => button.dataset.does === goal.does) ?? buttons[0] ?? root.current.querySelector<HTMLInputElement>("[data-add]"))?.focus();
  });
  const move = (index: number, by: 1 | -1) => { next.current = { row: index + by, does: by < 0 ? "up" : "down" }; onChange(items.toSpliced(index, 1).toSpliced(index + by, 0, items[index])); };
  const remove = (item: T, index: number) => { next.current = { row: index, does: "remove" }; setAsking(null); if (onRemove) onRemove(item, index); else onChange(items.toSpliced(index, 1)); };
  return <div ref={root} className="flex flex-col gap-3">
    {items.length === 0 ? <Note>{empty}</Note> : <ul className={cn("flex flex-col", fold && "gap-2")}>{items.map((item, index) => {
      const id = idOf(item, index), name = nameOf(item) || `${index + 1}`, change = (value: T) => onChange(items.with(index, value)), wrong = wrongOf?.(item), warning = warn?.(item);
      if (fold) {
        const on = fold.open === id, body = `${list}-${index}`;
        return <li key={id} data-row={index} data-settle={id} className={cn("rounded-2xl ring-1 ring-border ring-inset", on && "ring-brand-selected-edge", wrong && "ring-status-danger/60")}>
          <button type="button" data-does="open" aria-expanded={on} aria-controls={body} onClick={() => fold.onOpen(on ? null : id)} className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left outline-none hover:bg-muted/60 focus-visible:pf-focus-outline">
            {on ? <span className="min-w-0 flex-1 text-sm font-semibold text-muted-foreground">{fold.noun} {index + 1}<span className="sr-only">: {name}</span></span>
              : <span className="min-w-0 flex-1"><span className="line-clamp-2 text-[15px] leading-snug font-medium wrap-anywhere">{fold.titleOf(item)}</span><span className="mt-0.5 block text-sm leading-snug text-pretty text-muted-foreground">{fold.detailOf(item)}</span></span>}
            <ChevronDown aria-hidden="true" className={cn("size-4.5 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none", on && "rotate-180")} />
          </button>
          {wrong && <div className="px-3.5 pb-3"><Wrong>{wrong}</Wrong></div>}
          {on && <div id={body} className="flex flex-col gap-4.5 px-3.5 pb-2">
            {row(item, index, change)}
            {asking === id && warning ? <Asking name={name} warning={warning} onKeep={() => { next.current = { row: index, does: "remove" }; setAsking(null); }} onTake={() => remove(item, index)} />
              : <div className="-mx-1.5 flex items-center gap-0.5 border-t border-border pt-1.5">
                {items.length > 1 && <Order name={name} index={index} last={items.length - 1} onMove={by => move(index, by)} />}
                <Button type="button" variant="ghost" data-does="remove" aria-label={`Quitar ${name}`} className="ml-auto h-10 rounded-xl px-3 text-status-danger hover:text-status-danger pointer-coarse:h-11" onClick={() => warning ? setAsking(id) : remove(item, index)}>Quitar</Button>
              </div>}
          </div>}
        </li>;
      }
      // What is only a name goes in one line with its buttons.
      if (line) return <li key={id} data-row={index} data-settle={id} className="border-t border-border py-1 first:border-t-0">
        <div className="flex items-start gap-0.5"><div className="min-w-0 flex-1">{row(item, index, change)}</div>
          {items.length > 1 && <Order name={name} index={index} last={items.length - 1} onMove={by => move(index, by)} />}
          <Button type="button" variant="ghost" data-does="remove" aria-label={`Quitar ${name}`} className={ICON_BUTTON} onClick={() => remove(item, index)}><X aria-hidden="true" /></Button></div>
        {wrong && <div className="px-2 pb-1.5"><Wrong>{wrong}</Wrong></div>}
      </li>;
      return <li key={id} data-row={index} data-settle={id} className="flex flex-col gap-1 border-t border-border py-2.5 first:border-t-0 first:pt-0">
        <div className="flex items-start gap-1.5">{numbered && <span aria-hidden="true" className="mt-1.5 grid size-7 shrink-0 place-items-center rounded-full bg-muted text-[13px] font-semibold tabular-nums">{index + 1}</span>}<div className="min-w-0 flex-1">{row(item, index, change)}</div></div>
        {wrong && <div className="px-2"><Wrong>{wrong}</Wrong></div>}
        {asking === id && warning ? <Asking name={name} warning={warning} onKeep={() => { next.current = { row: index, does: "remove" }; setAsking(null); }} onTake={() => remove(item, index)} /> : <div className="flex items-center gap-0.5 pl-2">
          <div className="min-w-0 flex-1">{meta?.(item, index, change)}</div>
          {items.length > 1 && <Order name={name} index={index} last={items.length - 1} onMove={by => move(index, by)} />}
          <Button type="button" variant="ghost" data-does="remove" aria-label={`Quitar ${name}`} className={ICON_BUTTON} onClick={() => warning ? setAsking(id) : remove(item, index)}><X aria-hidden="true" /></Button>
        </div>}
      </li>;
    })}</ul>}
    {items.length < limit ? <AddField label={add.label} max={add.max} onAdd={text => { const made = add.make(text); onChange([...items, made]); add.added?.(made); }} /> : <Note>Ya tienes {limit}, que es lo más que cabe aquí.</Note>}
    {children}
  </div>;
}

const Order = ({ name, index, last, onMove }: { name: string; index: number; last: number; onMove: (by: 1 | -1) => void }) => <>
  <Button type="button" variant="ghost" data-does="up" aria-label={`Subir ${name}`} disabled={index === 0} className={ICON_BUTTON} onClick={() => onMove(-1)}><ChevronUp aria-hidden="true" /></Button>
  <Button type="button" variant="ghost" data-does="down" aria-label={`Bajar ${name}`} disabled={index === last} className={ICON_BUTTON} onClick={() => onMove(1)}><ChevronDown aria-hidden="true" /></Button></>;

const Asking = ({ name, warning, onKeep, onTake }: { name: string; warning: string; onKeep: () => void; onTake: () => void }) => <div role="alertdialog" aria-label={`Quitar ${name}`} className="mb-2 flex flex-col gap-3 rounded-2xl bg-muted p-3.5">
  <p className="text-sm text-pretty">{warning}</p>
  <div className="flex gap-2"><Button type="button" variant="outline" autoFocus className="h-10 rounded-xl px-3.5" onClick={onKeep}>Cancelar</Button><Button type="button" variant="ghost" className="h-10 rounded-xl px-3.5 text-status-danger hover:text-status-danger" onClick={onTake}>Quitar</Button></div>
</div>;

/** One of two, always one: both halves the same size. */
export function Either<T extends string>({ label, options, value, onChange }: { label: string; options: readonly (readonly [value: T, text: string])[]; value: T; onChange: (value: T) => void }) {
  const id = useId();
  return <div className="flex flex-col gap-2"><p id={id} className="text-sm font-medium">{label}</p>
    <div role="group" aria-labelledby={id} className="relative grid grid-cols-2 rounded-xl bg-muted p-1"><Mark className="rounded-lg bg-card shadow-xs" />{options.map(([one, text]) => <button key={one} type="button" aria-pressed={value === one} onClick={() => { if (value !== one) onChange(one); }}
      className="min-h-9 rounded-lg px-2.5 text-sm font-semibold text-muted-foreground outline-none hover:text-foreground focus-visible:pf-focus-outline aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-xs pointer-coarse:min-h-10">{text}</button>)}</div></div>;
}

/** What is written here counts although «Agregar» was not pressed: on leaving the field, and on closing the panel. */
function AddField({ label, max, onAdd }: { label: string; max: number; onAdd: (text: string) => void }) {
  const [text, setText] = useState(""), field = useRef<HTMLInputElement>(null), latest = useRef({ text, onAdd });
  useEffect(() => { latest.current = { text, onAdd }; });
  useEffect(() => () => { const { text, onAdd } = latest.current; if (text.trim()) onAdd(text.trim()); }, []);
  const add = () => {
    if (!text.trim()) return;
    onAdd(text.trim());
    latest.current.text = "";
    setText("");
  };
  return <div className="flex gap-2">
    <Input ref={field} data-add aria-label={label} placeholder={label} value={text} maxLength={max} onChange={event => setText(event.target.value)} onBlur={add} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); add(); } }} className={cn(FIELD, "h-11 min-w-0 flex-1")} />
    {/* Pressing it leaves the field, and leaving the field already adds: here only the focus comes back, for the next one. */}
    <Button type="button" variant="outline" className="h-11 rounded-xl px-4" onClick={() => { add(); field.current?.focus(); }}>Agregar</Button>
  </div>;
}

export const Foot = ({ children }: { children: ReactNode }) => <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border px-3.5 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">{children}</footer>;
export const TakeAway = ({ children, onClick }: { children: ReactNode; onClick: () => void }) =>
  <Button type="button" variant="ghost" className="ml-auto h-10 rounded-xl px-3.5 text-status-danger hover:text-status-danger pointer-coarse:h-11" onClick={onClick}>{children}</Button>;
