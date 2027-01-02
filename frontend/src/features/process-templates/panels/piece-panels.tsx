import { useState } from "react";
import { ScanSearch } from "lucide-react";
import { notifyActionResult } from "@/components/feedback/notify";
import { CriterionFields } from "@/features/vacancy-checklist/editor/criterion-dialog";
import { WhatTheySee } from "@/features/client-view/ui/what-they-see";
import type { Criterion } from "@/features/vacancy-checklist/model";
import { wordsOf } from "@/features/process-locks/model";
import { asks, drop, lockable, needsOf, setNeed } from "../automations";
import { hasInterview, INTERVIEW_WITH, type ColumnInterview, type Definition, type InterviewWith } from "../definition";
import { dropInterview, isSame, MAX_CANDIDATES, MAX_CLIENT_MESSAGE, MAX_CRITERIA, MAX_DAYS, MAX_INTERVIEW_MESSAGE, MAX_NAME, MAX_STEPS, setInterview, setMaxDays, setSteps, stepCount, takeAway } from "../edit";
import { PIECE_ICONS } from "../icons";
import { USUAL_PORTAL } from "../model";
import { clientSees, days, duration, many, MODE_NAMES, portalWords } from "../walk";
import { ApprovalFoot, SaysNo } from "./automation-panels";
import type { ColumnPanelProps } from "./column-panel";
import { Body, Chip, Either, Fact, Foot, Go, Group, Line, ListEditor, Message, Note, Stepper, TakeAway, Toggle } from "./parts";

const IMPORTANCE = { required: "Obligatorio", desirable: "Deseable" } as const;
const MAX_LABEL = 200;

export function ChecklistBody({ definition, problems, readOnly, onChange }: ColumnPanelProps) {
  const { checklist } = definition;
  const [open, setOpen] = useState<string | null>(null);
  if (readOnly) return <Body>{checklist.length === 0 ? <Note>Todavía no hay requisitos en la checklist.</Note> : checklist.map(criterion => <Fact key={criterion.id} label={IMPORTANCE[criterion.importance]}>{criterion.label}</Fact>)}</Body>;
  const another = () => {
    const id = crypto.randomUUID();
    onChange({ ...definition, checklist: [...checklist, { id, kind: "skill", label: "", importance: "required", params: { name: "" } }] });
    setOpen(id);
  };
  return <Body>
    <ListEditor<Criterion> items={checklist} idOf={criterion => criterion.id} nameOf={criterion => criterion.label} limit={MAX_CRITERIA} empty="Todavía no hay requisitos. Escribe el primero."
      onChange={next => onChange({ ...definition, checklist: next })} wrongOf={criterion => problems.find(one => one.piece === "checklist" && one.id === criterion.id)?.text}
      add={{ label: "Otro requisito", max: MAX_LABEL, make: label => ({ id: crypto.randomUUID(), kind: "manual", label, importance: "required", params: {} }) }}
      fold={{ noun: "Requisito", open, onOpen: setOpen, titleOf: criterion => criterion.label.trim() || "Sin terminar", detailOf: criterion => `${IMPORTANCE[criterion.importance]}. ${criterion.kind === "manual" ? "Lo revisas tú" : "Se revisa solo"}` }}
      row={(criterion, _, change) => <>
        {criterion.kind === "manual" ? <Line boxed label="Requisito" value={criterion.label} max={MAX_LABEL} onChange={label => change({ ...criterion, label })} /> : <CriterionFields draft={criterion} questions={definition.questions} onChange={change} />}
        <Either label="Qué tan importante es" options={[["required", IMPORTANCE.required], ["desirable", IMPORTANCE.desirable]]} value={criterion.importance} onChange={importance => change({ ...criterion, importance })} />
      </>}>
      {checklist.length < MAX_CRITERIA && <Go icon={ScanSearch} label="Uno que se revisa solo" value="Habilidad, idioma, estudios, ubicación…" onClick={another} />}
    </ListEditor>
    <Note>Lo que revisas siempre. Lo de cada puesto se agrega en su vacante.</Note>
  </Body>;
}

/** Where somebody is inside a column. The same list in the panel of the column and in its own. */
export function Steps({ definition, column, problems, vacancy, onChange }: ColumnPanelProps) {
  const steps = column.steps ?? [], set = (next: string[]) => onChange(setSteps(definition, column.key, next));
  const wrong = problems.find(problem => problem.piece === "substates" && problem.column === column.key), rest = MAX_STEPS - stepCount(definition);
  const remove = (step: string, index: number) => {
    // Whoever is in it would be left without a step: it is emptied on the board first.
    if (column.id && vacancy?.stepsInUse[column.id]?.includes(step)) return notifyActionResult({ key: "template-tip", type: "info", title: `Todavía hay alguien en «${step}»`, description: "Cámbialo de paso en el pipeline y luego lo quitas." });
    set(steps.toSpliced(index, 1));
  };
  return <div className="flex flex-col gap-3">
    <p className="text-sm text-pretty text-muted-foreground">Para saber en qué va cada quien sin hacer otra columna. Al pasar a otra columna empiezan sin paso.</p>
    {/* A step has nothing but its name, so its place is what tells it apart while it is written. */}
    <ListEditor items={steps} idOf={(_, index) => String(index)} nameOf={step => step} line limit={steps.length + rest} empty="Todavía no hay pasos. Escribe el primero, por ejemplo «No contesta»."
      onChange={set} onRemove={remove} wrongOf={step => wrong?.id === step.trim() ? wrong.text : undefined} add={{ label: "Otro paso", max: MAX_NAME, make: name => name }}
      row={(step, index, change) => <Line label={`Paso ${index + 1}`} value={step} max={MAX_NAME} onChange={change} />} />
  </div>;
}

export function SubstatesBody(props: ColumnPanelProps) {
  const steps = props.column.steps ?? [];
  if (props.readOnly) return <Body>{steps.length === 0 ? <Note>«{props.column.name}» no tiene pasos.</Note> : <ol className="flex list-inside list-decimal flex-col gap-2 text-[15px]">{steps.map(step => <li key={step}>{step}</li>)}</ol>}</Body>;
  return <Body><Steps {...props} /></Body>;
}

/** What is needed to go on from this column. Only what the column has can be asked for. */
export function Needs({ definition, column, onChange }: ColumnPanelProps) {
  return <>{lockable(definition, column).map(kind => <Toggle key={kind} label={wordsOf(kind).rule} detail={wordsOf(kind).rules} checked={needsOf(definition, column).includes(kind)} onChange={on => onChange(setNeed(definition, column.key, kind, on))} />)}</>;
}
export const NEEDS_NOTE = "Sin esto nadie pasa. Quien lleva la vacante se lo puede saltar escribiendo por qué, y queda en el historial.";
export function NeedsBody(props: ColumnPanelProps) {
  const { definition, column, readOnly } = props, asked = needsOf(definition, column);
  return <Body>
    {readOnly ? <Fact label="Para salir de aquí">{asked.map(kind => wordsOf(kind).rule).join(", ") || "No se pide nada"}</Fact> : <div className="flex flex-col gap-2.5"><Needs {...props} /></div>}
    <Note>{NEEDS_NOTE}</Note>
  </Body>;
}

export function PsychometricBody({ vacancy }: ColumnPanelProps) {
  return <Body><p className="text-[15px] leading-relaxed text-pretty">El candidato recibe un enlace por correo y tú ves el resultado en su tarjeta.</p><Note>{vacancy ? "Qué se evalúa se elige en Evaluación. Hasta entonces no se manda nada." : "Qué se evalúa lo eliges en cada vacante, porque depende del puesto. Hasta entonces no se manda nada."}</Note></Body>;
}

export function MaxDaysBody({ definition, column, readOnly, onChange }: ColumnPanelProps) {
  const value = column.max_days ?? 1;
  return <Body>
    {readOnly ? <Fact label="Tiempo máximo">{days(value, true)}</Fact> : <Stepper label="Tiempo máximo" value={value} min={1} max={MAX_DAYS} unit={["día hábil", "días hábiles"]} onChange={next => onChange(setMaxDays(definition, column.key, next))} />}
    <p className="text-[15px] leading-relaxed text-pretty">Quien llegue a ese tiempo sin moverse aparece en tu bandeja. En las columnas que no lo dicen son 7 días hábiles.</p>
  </Body>;
}

/** The three things that are taken away from the panel itself. */
export function PieceFoot(props: ColumnPanelProps) {
  const { definition, column, selection, onChange, onClose } = props, { piece } = selection;
  if (piece === "approval" || piece === "advance" && asks(column)) return <ApprovalFoot {...props} />;
  if (piece === "advance" || piece === "notice") {
    if (piece === "advance" && (column.purpose === "client_approval" || !column.advance)) return null;
    return <Foot><TakeAway onClick={() => { onChange(drop(definition, piece, column.key)); onClose(); }}>Quitar de esta columna</TakeAway></Foot>;
  }
  if (piece === "interview" && hasInterview(column, definition)) return <Foot><TakeAway onClick={() => { onChange(dropInterview(definition, column.key)); onClose(); }}>Quitar de esta columna</TakeAway></Foot>;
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
export function PortalBody({ definition, readOnly, vacancy, onChange }: ColumnPanelProps) {
  const { portal, ...client } = definition.client;
  if (readOnly) return <Body><Fact label="Qué ve">{portalWords(portal ?? USUAL_PORTAL)}</Fact>{!vacancy && <Note>En cada vacante lo puedes cambiar, y ahí eliges quién la ve.</Note>}</Body>;
  return <Body><WhatTheySee value={portal ?? USUAL_PORTAL} readOnly={false} onChange={next => onChange({ ...definition, client: isSame(next, USUAL_PORTAL) ? client : { ...client, portal: next } })} />
    <Note>Así empieza cada vacante nueva. Ahí eliges también quién la ve.</Note></Body>;
}

export function ClientBody(props: ColumnPanelProps) {
  const { definition, column, readOnly, onChange, onSelect } = props;
  const { client } = definition, set = (next: Partial<Definition["client"]>) => onChange({ ...definition, client: { ...client, ...next } });
  const always = <><Note>El sueldo y el contacto no se guardan aquí: siempre se deciden en cada envío.</Note>
    <Go icon={PIECE_ICONS.portal} label="Lo que ve en su portal" value={portalWords(client.portal ?? USUAL_PORTAL)} onClick={() => onSelect({ piece: "portal", column: column.key })} /></>;
  if (readOnly) return <Body><Fact label="Mensaje">{client.message ?? "Uno sugerido, con los nombres de cada envío"}</Fact><Fact label="Qué ve">{clientSees(definition).replace(/^./, first => first.toUpperCase())}</Fact><Fact label="Para responder tiene">{days(client.days)}</Fact><Fact label="Si dice que sí">{client.auto_advance ? "El candidato avanza solo. Se puede deshacer" : "Avisa, y se decide cuándo avanza"}</Fact><SaysNo {...props} />{always}</Body>;
  return <Body>
    <Message label="Tu mensaje" hint={client.message ? undefined : "Sin mensaje, cada envío empieza con uno sugerido que nombra a las personas."} value={client.message} max={MAX_CLIENT_MESSAGE} placeholder="Te comparto a quienes mejor encajan con lo que buscas." onChange={message => set({ message })} />
    <Group title="Qué ve">
      <Toggle label="CV" detail="Puede traer su teléfono y su correo" checked={client.cv} onChange={cv => set({ cv })} />
      <Toggle label="Requisitos de la vacante" detail="Cuáles cumple cada persona" checked={client.requirements} onChange={requirements => set({ requirements })} />
    </Group>
    <Group title="Para responder tiene"><Stepper label="Días para responder" value={client.days} min={1} max={MAX_DAYS} unit={["día", "días"]} onChange={value => set({ days: value })} /></Group>
    <Group title="Si dice que sí"><Toggle label="Avanza solo" detail="Se puede deshacer" checked={client.auto_advance} onChange={auto_advance => set({ auto_advance })} /></Group>
    <SaysNo {...props} />
    {always}
  </Body>;
}

const LENGTHS = [20, 30, 45, 60], MODES = ["video", "in_person", "phone"] as const;
const WITH_NAMES: Record<InterviewWith, string> = { recruiter: "El reclutador", client: "Tu cliente", both: "Los dos" };

/** Common interview fields: duration, mode, message. Used by both the loose and the column interview. */
function InterviewFields({ value, free, setFree, readOnly, onChange }: { value: { minutes: number; mode: string; message: string | null }; free: boolean; setFree: (on: boolean) => void; readOnly: boolean; onChange: (next: Partial<{ minutes: number; mode: "video" | "in_person" | "phone"; message: string | null }>) => void }) {
  const invites = <Note>PeopleFlow manda la invitación, y recuerda un día y media hora antes.</Note>;
  if (readOnly) return <><Fact label="Cuánto dura">{duration(value.minutes)}</Fact><Fact label="Cómo">{MODE_NAMES[value.mode as keyof typeof MODE_NAMES] ?? value.mode}</Fact>{value.message && <Fact label="Lo que se le dice al candidato">{value.message}</Fact>}{invites}</>;
  return <>
    <Group title="Cuánto dura">
      <div className="flex flex-wrap gap-2">
        {LENGTHS.map(minutes => <Chip key={minutes} on={!free && value.minutes === minutes} onClick={() => { setFree(false); onChange({ minutes }); }}>{minutes === 60 ? "1 hora" : `${minutes} min`}</Chip>)}
        <Chip on={free} onClick={() => setFree(true)}>Otra duración</Chip>
      </div>
      {free && <Stepper label="Duración" value={value.minutes} min={5} max={720} unit={["minuto", "minutos"]} onChange={minutes => onChange({ minutes })} />}
    </Group>
    <Group title="Cómo"><div className="flex flex-wrap gap-2">{MODES.map(mode => <Chip key={mode} on={value.mode === mode} onClick={() => onChange({ mode })}>{MODE_NAMES[mode]}</Chip>)}</div></Group>
    <Message label="Algo que deba saber el candidato" rows={3} value={value.message} max={MAX_INTERVIEW_MESSAGE} placeholder="Conéctate 5 minutos antes y ten tu CV a la mano." onChange={message => onChange({ message })} />
    {invites}
  </>;
}

export function InterviewBody({ definition, column, readOnly, onChange }: ColumnPanelProps) {
  const ci = hasInterview(column, definition);
  const [free, setFree] = useState(!LENGTHS.includes(ci?.minutes ?? definition.interview.minutes));
  // Changing one of before writes it in its column; the others keep what the template says of all of them.
  if (ci) {
    const set = (next: Partial<ColumnInterview>) => onChange(setInterview(definition, column.key, next));
    if (readOnly) return <Body><Fact label="Quién entrevista">{WITH_NAMES[ci.with]}</Fact><InterviewFields value={ci} free={free} setFree={setFree} readOnly onChange={() => {}} /></Body>;
    return <Body>
      <Group title="Quién entrevista"><div className="flex flex-wrap gap-2">{INTERVIEW_WITH.map(w => <Chip key={w} on={ci.with === w} onClick={() => set({ with: w })}>{WITH_NAMES[w]}</Chip>)}</div></Group>
      <InterviewFields value={ci} free={free} setFree={setFree} readOnly={false} onChange={set} />
    </Body>;
  }
  const { interview } = definition, set = (next: Partial<Definition["interview"]>) => onChange({ ...definition, interview: { ...interview, ...next } });
  return <Body><InterviewFields value={interview} free={free} setFree={setFree} readOnly={readOnly} onChange={set} /></Body>;
}
