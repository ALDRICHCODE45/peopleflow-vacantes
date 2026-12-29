import { useState } from "react";
import { ScanSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CriterionFields } from "@/features/vacancy-checklist/editor/criterion-dialog";
import { WhatTheySee } from "@/features/client-view/ui/what-they-see";
import type { Criterion } from "@/features/vacancy-checklist/model";
import { drop } from "../automations";
import type { Definition } from "../definition";
import { isSame, MAX_CANDIDATES, MAX_CLIENT_MESSAGE, MAX_CRITERIA, MAX_DAYS, MAX_INTERVIEW_MESSAGE, MAX_NAME, MAX_SUBSTATES, setMaxDays, takeAway } from "../edit";
import { PIECE_ICONS } from "../icons";
import { USUAL_PORTAL } from "../model";
import { clientSees, days, duration, many, MODE_NAMES, portalWords } from "../walk";
import type { ColumnPanelProps } from "./column-panel";
import { Body, Chip, Fact, Foot, Go, Group, Line, ListEditor, Message, Note, Stepper, TakeAway, Toggle } from "./parts";

const IMPORTANCE = { required: "Obligatorio", desirable: "Deseable" } as const;
const MAX_LABEL = 200;

export function ChecklistBody({ definition, problems, readOnly, onChange }: ColumnPanelProps) {
  const { checklist } = definition;
  const [open, setOpen] = useState<string | null>(null);
  const problem = (criterion: Criterion) => problems.find(one => one.piece === "checklist" && one.id === criterion.id)?.text;
  if (readOnly) return <Body>{checklist.length === 0 ? <Note>Todavía no hay requisitos en la checklist.</Note> : checklist.map(criterion => <Fact key={criterion.id} label={IMPORTANCE[criterion.importance]}>{criterion.label}</Fact>)}</Body>;
  const another = () => {
    const id = crypto.randomUUID();
    onChange({ ...definition, checklist: [...checklist, { id, kind: "skill", label: "", importance: "required", params: { name: "" } }] });
    setOpen(id);
  };
  return <Body>
    <ListEditor<Criterion> items={checklist} idOf={criterion => criterion.id} nameOf={criterion => criterion.label} limit={MAX_CRITERIA} empty="Todavía no hay requisitos. Escribe el primero."
      onChange={next => onChange({ ...definition, checklist: next })} wrongOf={problem}
      add={{ label: "Otro requisito", max: MAX_LABEL, make: label => ({ id: crypto.randomUUID(), kind: "manual", label, importance: "required", params: {} }) }}
      row={(criterion, _, change) => criterion.kind === "manual" && open !== criterion.id
        ? <Line label="Requisito" value={criterion.label} max={MAX_LABEL} onChange={label => change({ ...criterion, label })} />
        : open === criterion.id ? <div className="flex flex-col gap-4 px-2 pb-1">
          <CriterionFields draft={criterion} questions={definition.questions} onChange={change} />
          <Button type="button" variant="outline" className="h-10 self-start rounded-xl px-4" onClick={() => setOpen(null)}>Listo</Button>
        </div> : <button type="button" onClick={() => setOpen(criterion.id)} className="min-h-10 w-full rounded-lg px-2 text-left text-[15px] leading-snug font-medium wrap-anywhere outline-none hover:bg-muted focus-visible:pf-focus-outline">{criterion.label || "Requisito nuevo"}<span className="block text-sm font-normal text-primary-text">Cambiar</span></button>}
      meta={(criterion, _, change) => <button type="button" aria-label={`${IMPORTANCE[criterion.importance]}. Cambiar`} aria-pressed={criterion.importance === "required"} onClick={() => change({ ...criterion, importance: criterion.importance === "required" ? "desirable" : "required" })}
        className="min-h-10 rounded-lg px-2.5 text-[13px] font-semibold text-muted-foreground ring-1 ring-border outline-none ring-inset hover:bg-muted focus-visible:pf-focus-outline aria-pressed:bg-brand-selected aria-pressed:text-brand-selected-foreground aria-pressed:ring-transparent">{IMPORTANCE[criterion.importance]}</button>}>
      {checklist.length < MAX_CRITERIA && open === null && <Go icon={ScanSearch} label="Uno que se revisa solo" value="Habilidad, idioma, estudios, ubicación…" onClick={another} />}
    </ListEditor>
    <Note>Lo que revisas siempre. Lo de cada puesto se agrega en su vacante.</Note>
  </Body>;
}

export function SubstatesBody({ definition, problems, readOnly, onChange }: ColumnPanelProps) {
  const { substates } = definition, set = (next: string[]) => onChange({ ...definition, substates: next });
  if (readOnly) return <Body>{substates.length === 0 ? <Note>«En proceso» no tiene pasos.</Note> : <ol className="flex list-inside list-decimal flex-col gap-2 text-[15px]">{substates.map(step => <li key={step}>{step}</li>)}</ol>}</Body>;
  const wrong = problems.find(problem => problem.piece === "substates");
  return <Body>
    {/* A step has nothing but its name, so its place is what tells it apart while it is written. */}
    <ListEditor items={substates} idOf={(_, index) => String(index)} nameOf={step => step} numbered limit={MAX_SUBSTATES} empty="Todavía no hay pasos. Escribe el primero, por ejemplo «Oferta»."
      onChange={set} wrongOf={step => wrong?.id === step.trim() ? wrong.text : undefined} add={{ label: "Otro paso", max: MAX_NAME, make: name => name }}
      row={(step, index, change) => <Line label={`Paso ${index + 1}`} value={step} max={MAX_NAME} onChange={change} />} />
  </Body>;
}

export function PsychometricBody() {
  return <Body><p className="text-[15px] leading-relaxed text-pretty">El candidato recibe un enlace por correo y tú ves el resultado en su tarjeta.</p><Note>Qué se evalúa lo eliges en cada vacante, porque depende del puesto. Hasta entonces no se manda nada.</Note></Body>;
}

export function MaxDaysBody({ definition, column, readOnly, onChange }: ColumnPanelProps) {
  const value = column.max_days ?? 1;
  return <Body>
    {readOnly ? <Fact label="Tiempo máximo">{days(value, true)}</Fact> : <Stepper label="Tiempo máximo" value={value} min={1} max={MAX_DAYS} unit={["día hábil", "días hábiles"]} onChange={next => onChange(setMaxDays(definition, column.key, next))} />}
    <p className="text-[15px] leading-relaxed text-pretty">Quien llegue a ese tiempo sin moverse aparece en tu bandeja. En las columnas que no lo dicen son 7 días hábiles.</p>
  </Body>;
}

/** The three things that are taken away from the panel itself. */
export function PieceFoot({ definition, column, selection, onChange, onClose }: ColumnPanelProps) {
  const { piece } = selection;
  if (piece === "advance" || piece === "notice") {
    if (piece === "advance" && (column.purpose === "client_approval" || !column.advance)) return null;
    return <Foot><TakeAway onClick={() => { onChange(drop(definition, piece, column.key)); onClose(); }}>Quitar de esta columna</TakeAway></Foot>;
  }
  if (piece !== "checklist" && piece !== "psychometric" && piece !== "max_days") return null;
  const has = piece === "max_days" ? column.max_days !== null : column[piece];
  return has ? <Foot><TakeAway onClick={() => { onChange(takeAway(definition, piece, column.key)); onClose(); }}>Quitar de esta columna</TakeAway></Foot> : null;
}

const GOAL = { candidates: 3, business_days: 5 };
export function DeliveredBody({ definition, readOnly, onChange }: ColumnPanelProps) {
  const { delivery } = definition, set = (next: Definition["delivery"]) => onChange({ ...definition, delivery: next });
  if (readOnly) return <Body>{delivery ? <Fact label="Lo que prometes">{many(delivery.candidates, "candidato", "candidatos")} en {days(delivery.business_days, true)}</Fact> : <Note>Cuántos candidatos y para cuándo se dice en cada vacante.</Note>}</Body>;
  return <Body>
    <Toggle label="Decir cuántos y para cuándo" detail={delivery ? "Cada vacante nueva empieza con esto" : "Hoy se dice en cada vacante"} checked={delivery !== null} onChange={on => set(on ? GOAL : null)} />
    {delivery && <>
      <Group title="Cuántos candidatos"><Stepper label="Cuántos candidatos" value={delivery.candidates} min={1} max={MAX_CANDIDATES} unit={["candidato", "candidatos"]} onChange={candidates => set({ ...delivery, candidates })} /></Group>
      <Group title="En cuánto tiempo"><Stepper label="En cuánto tiempo" value={delivery.business_days} min={1} max={MAX_DAYS} unit={["día hábil", "días hábiles"]} onChange={business_days => set({ ...delivery, business_days })} /></Group>
      <Note>La fecha se calcula al crear la vacante, y ahí la puedes cambiar.</Note>
    </>}
  </Body>;
}

/** The usual one is not written: a template that says nothing about it keeps being the same document. */
export function PortalBody({ definition, readOnly, onChange }: ColumnPanelProps) {
  const { portal, ...client } = definition.client;
  if (readOnly) return <Body><Fact label="Qué ve">{portalWords(portal ?? USUAL_PORTAL)}</Fact><Note>En cada vacante lo puedes cambiar, y ahí eliges quién la ve.</Note></Body>;
  return <Body><WhatTheySee value={portal ?? USUAL_PORTAL} readOnly={false} onChange={next => onChange({ ...definition, client: isSame(next, USUAL_PORTAL) ? client : { ...client, portal: next } })} />
    <Note>Así empieza cada vacante nueva. Ahí eliges también quién la ve.</Note></Body>;
}

export function ClientBody({ definition, column, readOnly, onChange, onSelect }: ColumnPanelProps) {
  const { client } = definition, set = (next: Partial<Definition["client"]>) => onChange({ ...definition, client: { ...client, ...next } });
  const always = <><Note>El sueldo y el contacto no se guardan aquí: siempre se deciden en cada envío.</Note>
    <Go icon={PIECE_ICONS.portal} label="Lo que ve en su portal" value={portalWords(client.portal ?? USUAL_PORTAL)} onClick={() => onSelect({ piece: "portal", column: column.key })} /></>;
  if (readOnly) return <Body><Fact label="Mensaje">{client.message ?? "Uno sugerido, con los nombres de cada envío"}</Fact><Fact label="Qué ve">{clientSees(definition).replace(/^./, first => first.toUpperCase())}</Fact><Fact label="Para responder tiene">{days(client.days)}</Fact><Fact label="Si dice que sí">{client.auto_advance ? "El candidato avanza solo. Se puede deshacer" : "Avisa, y se decide cuándo avanza"}</Fact>{always}</Body>;
  return <Body>
    <Message label="Tu mensaje" hint={client.message ? undefined : "Sin mensaje, cada envío empieza con uno sugerido que nombra a las personas."} value={client.message} max={MAX_CLIENT_MESSAGE} placeholder="Te comparto a quienes mejor encajan con lo que buscas." onChange={message => set({ message })} />
    <Group title="Qué ve">
      <Toggle label="CV" detail="Puede traer su teléfono y su correo" checked={client.cv} onChange={cv => set({ cv })} />
      <Toggle label="Requisitos de la vacante" detail="Cuáles cumple cada persona" checked={client.requirements} onChange={requirements => set({ requirements })} />
    </Group>
    <Group title="Para responder tiene"><Stepper label="Días para responder" value={client.days} min={1} max={MAX_DAYS} unit={["día", "días"]} onChange={value => set({ days: value })} /></Group>
    <Group title="Si dice que sí"><Toggle label="Avanza solo" detail="Se puede deshacer" checked={client.auto_advance} onChange={auto_advance => set({ auto_advance })} /></Group>
    {always}
  </Body>;
}

const LENGTHS = [30, 45, 60], MODES = ["video", "in_person", "phone"] as const;
export function InterviewBody({ definition, readOnly, onChange }: ColumnPanelProps) {
  const { interview } = definition, set = (next: Partial<Definition["interview"]>) => onChange({ ...definition, interview: { ...interview, ...next } });
  const [free, setFree] = useState(!LENGTHS.includes(interview.minutes));
  const invites = <Note>PeopleFlow manda la invitación, y recuerda un día y media hora antes.</Note>;
  if (readOnly) return <Body><Fact label="Cuánto duran">{duration(interview.minutes)}</Fact><Fact label="Cómo">{MODE_NAMES[interview.mode]}</Fact>{interview.message && <Fact label="Lo que se le dice al candidato">{interview.message}</Fact>}{invites}</Body>;
  return <Body>
    <Group title="Cuánto duran">
      <div className="flex flex-wrap gap-2">
        {LENGTHS.map(minutes => <Chip key={minutes} on={!free && interview.minutes === minutes} onClick={() => { setFree(false); set({ minutes }); }}>{minutes === 60 ? "1 hora" : `${minutes} min`}</Chip>)}
        <Chip on={free} onClick={() => setFree(true)}>Otra duración</Chip>
      </div>
      {free && <Stepper label="Duración" value={interview.minutes} min={5} max={720} unit={["minuto", "minutos"]} onChange={minutes => set({ minutes })} />}
    </Group>
    <Group title="Cómo"><div className="flex flex-wrap gap-2">{MODES.map(mode => <Chip key={mode} on={interview.mode === mode} onClick={() => set({ mode })}>{MODE_NAMES[mode]}</Chip>)}</div></Group>
    <Message label="Algo que deba saber el candidato" rows={3} value={interview.message} max={MAX_INTERVIEW_MESSAGE} placeholder="Conéctate 5 minutos antes y ten tu CV a la mano." onChange={message => set({ message })} />
    {invites}
  </Body>;
}
