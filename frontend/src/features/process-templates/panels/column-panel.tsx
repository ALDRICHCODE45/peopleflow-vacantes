import { useEffect, useId, useRef } from "react";
import { ChevronLeft, ChevronRight, Flag, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { STAGE_KIND_LABELS, type ProgressionKind } from "@/features/jobs/drafts/pipeline/editor-model";
import { answersIn, asks, backOf, beforeHiring, drop, dropApproval, lockable, MODES, needsOf, nextOf, noStepOf, RECIPIENTS, ruleOf, setApproval, setNotice, setRule, WHENS, whensOf } from "../automations";
import { wordsOf } from "@/features/process-locks/model";
import { hasInterview, PURPOSES, type Column, type Definition } from "../definition";
import { canMove, columnOf, dropInterview, fits, give, indexOf, isOwn, MAX_DAYS, MAX_NAME, moveColumn, PURPOSE_NAMES, renameColumn, setMaxDays, setPurpose, takeAway } from "../edit";
import { PIECE_ICONS, PURPOSE_ICONS } from "../icons";
import type { PanelProps } from "../selection";
import { days, duration, many, MODE_NAMES } from "../walk";

import { Needs, NEEDS_NOTE, Steps } from "./piece-panels";
import { Body, Chip, Fact, FIELD, Foot, Go, Group, Note, Stepper, TakeAway, Toggle, Wrong } from "./parts";

/** «El reclutador, por teléfono, 20 minutos». */
function interviewSummary(column: Column, definition: Definition): string {
  const own = hasInterview(column, definition);
  return own ? [{ recruiter: "El reclutador", client: "Tu cliente", both: "Los dos" }[own.with], MODE_NAMES[own.mode].toLocaleLowerCase("es-MX"), duration(own.minutes)].join(", ") : "";
}

export type ColumnPanelProps = PanelProps & { column: Column };

export function ColumnBody(props: ColumnPanelProps) {
  const { definition, column, readOnly, onChange, onSelect } = props;
  const at = column.key, last = at === "placement", first = at === "new", delivered = definition.delivered_in === at;
  const give_ = (piece: "checklist" | "psychometric" | "max_days") => (on: boolean) => onChange(on ? give(definition, piece, at) : takeAway(definition, piece, at));
  const open = (piece: "approval" | "notice" | "questions" | "checklist" | "delivered" | "client" | "interview") => () => onSelect({ piece, column: at });
  const { questions, checklist, delivery, client } = definition;
  const goal = delivery ? `${many(delivery.candidates, "candidato", "candidatos")} en ${days(delivery.business_days, true)}` : "Se dice en cada vacante";

  const links = <>
    {first && <Go icon={PIECE_ICONS.questions} label="Preguntas al postularse" value={questions.length ? many(questions.length, "pregunta", "preguntas") : "Ninguna"} onClick={open("questions")} />}
    {column.purpose === "client_approval" && <Go icon={PIECE_ICONS.client} label="Lo que recibe tu cliente" value={`${days(client.days)} para responder`} onClick={open("client")} />}
  </>;
  const review = <Go icon={PIECE_ICONS.checklist} label="Ver la checklist" value={checklist.length ? many(checklist.length, "requisito", "requisitos") : "Todavía sin requisitos"} onClick={open("checklist")} />;
  const count = <Go icon={Flag} label="Tu entrega" value={goal} onClick={open("delivered")} />;

  const rule = ruleOf(definition, column);
  if (readOnly) return <Body>
    {column.purpose && <Fact label="Para qué es">{PURPOSE_NAMES[column.purpose]}</Fact>}
    {last && <Note>Quien llega aquí cubre una plaza.</Note>}
    {asks(column) && <Fact label="Visto bueno">Lo da el encargado de cada vacante, en {days(column.approval.days, true)}.</Fact>}
    {hasInterview(column, definition) !== null && <Go icon={PIECE_ICONS.interview} label="Entrevista" value={interviewSummary(column, definition)} onClick={open("interview")} />}
    {column.psychometric && <Fact label="Lo hace PeopleFlow">Manda la prueba psicométrica {first ? "al postularse" : "cuando alguien llega aquí"}.</Fact>}
    {column.max_days !== null && <Fact label="Tiempo máximo">Después de {days(column.max_days, true)} aparece en la bandeja.</Fact>}
    {rule && <Fact label="Avanza solo">{WHENS[rule.when].title}: {rule.mode === "auto" ? "pasa solo" : "lo propone en la bandeja"}</Fact>}
    {needsOf(definition, column).length > 0 && <Fact label="Para salir de aquí">{needsOf(definition, column).map(kind => wordsOf(kind).rule).join(", ")}</Fact>}
    {column.notice && !first && <Fact label="Avisa">{RECIPIENTS[column.notice.to]}: {column.notice.text}</Fact>}
    {!!column.steps?.length && <Fact label="Pasos">{column.steps.join(", ")}</Fact>}
    {(!last || delivered) && <div className="flex flex-col gap-2.5">{links}{column.checklist && review}{delivered && count}</div>}
  </Body>;

  return <Body>
    <Name {...props} />
    {isOwn(column) && <Group title="Para qué es"><div className="flex flex-wrap gap-2">
      {PURPOSES.filter(purpose => purpose !== "client_interview" || column.purpose === purpose).map(purpose => <Chip key={purpose} icon={PURPOSE_ICONS[purpose]} on={column.purpose === purpose} onClick={() => onChange(setPurpose(definition, at, purpose))}>{PURPOSE_NAMES[purpose]}</Chip>)}
    </div></Group>}
    {!last && <div className="flex flex-col gap-2.5 empty:hidden">{links}</div>}
    {last ? <Note>Quien llega aquí cubre una plaza.</Note> : <>
      <Group title="Pasos"><Steps {...props} /></Group>
      <Group title="Lo hace PeopleFlow">
        {column.purpose === "internal_validation" && <Toggle label="Pedir el visto bueno" detail="Alguien de tu equipo dice si avanza" checked={asks(column)} onChange={on => onChange(on ? setApproval(definition, at) : dropApproval(definition, at))}>
          {asks(column) && <Go icon={PIECE_ICONS.approval} label="El encargado" value={`${days(column.approval.days, true)} para responder`} onClick={open("approval")} />}</Toggle>}
        <Toggle label="Entrevista" detail="Aparece en «Por agendar» de tu calendario" checked={hasInterview(column, definition) !== null} onChange={on => onChange(on ? give(definition, "interview", at) : dropInterview(definition, at))}>
          {hasInterview(column, definition) !== null && <Go icon={PIECE_ICONS.interview} label="Quién y cómo" value={interviewSummary(column, definition)} onClick={open("interview")} />}</Toggle>
        <Toggle label="Mandar la prueba psicométrica" detail={first ? "Al postularse" : "Cuando alguien llega aquí"} checked={column.psychometric} onChange={give_("psychometric")} />
        {!first && <Toggle label="Avisar" detail="Cuando alguien llega aquí" checked={column.notice !== undefined} onChange={on => onChange(on ? setNotice(definition, at) : drop(definition, "notice", at))}>
          {column.notice && <Go icon={PIECE_ICONS.notice} label={RECIPIENTS[column.notice.to]} value={column.notice.text || "Escribe qué le toca hacer"} onClick={open("notice")} />}</Toggle>}
        <Leaves {...props} />
      </Group>
      <Group title="Lo cuidas tú">
        {!first && <Toggle label="Revisar la checklist" detail="Avisa si falta algo obligatorio" checked={column.checklist} onChange={give_("checklist")}>{review}</Toggle>}
        <Toggle label="Tiempo máximo" detail={column.max_days === null ? "Avisarte si alguien se queda aquí. Sin esto, a los 7 días hábiles" : `Después de ${days(column.max_days, true)} aparece en tu bandeja`} checked={column.max_days !== null} onChange={give_("max_days")}>
          <Stepper label="Tiempo máximo" value={column.max_days ?? 1} min={1} max={MAX_DAYS} unit={["día hábil", "días hábiles"]} onChange={value => onChange(setMaxDays(definition, at, value))} />
        </Toggle>
      </Group>
      {lockable(definition, column).length > 0 && <Group title="Qué hace falta para salir"><Needs {...props} />{needsOf(definition, column).length > 0 && <Note>{NEEDS_NOTE}</Note>}</Group>}
    </>}
    {delivered ? <Group title="Cuenta como entregado"><Note>Los que llegan aquí suman a tu entrega. Para que cuente en otra columna, actívalo en esa.</Note>{count}</Group>
      : fits(definition, "delivered", column) && <Toggle label="Cuenta como entregado" detail={`Hoy cuenta en «${columnOf(definition, definition.delivered_in)?.name}»`} checked={false} onChange={() => onChange(give(definition, "delivered", at))} />}
  </Body>;
}

/** How people leave this column: alone, when it can know something by itself, or by somebody's hand. */
function Leaves({ definition, column, onChange, onSelect }: ColumnPanelProps) {
  const rule = ruleOf(definition, column), can = whensOf(definition, column).length > 0;
  const go = rule && <Go icon={PIECE_ICONS.advance} label={WHENS[rule.when].title} value={`${MODES[rule.mode].title} a «${nextOf(definition, column.key)?.name}»`} onClick={() => onSelect({ piece: "advance", column: column.key })} />;
  if (column.purpose === "client_approval" || asks(column)) {
    const back = backOf(definition, column), stays = noStepOf(column), no = <Go icon={Undo2} label={`${asks(column) ? "El encargado" : "Tu cliente"} dice que no`} value={back ? `Regresa a «${back.name}»` : stays ? `Se queda en «${stays}»` : "Se queda y te pregunta"} onClick={() => onSelect({ piece: answersIn(definition, column), column: column.key })} />;
    return <>{go || <Note>Contratar siempre lo confirmas tú.</Note>}{no}</>;
  }
  if (can) return <Toggle label="Avanza solo" detail={rule ? "Quien no cumple se queda aquí" : "Hoy lo mueves tú"} checked={rule !== null} onChange={on => onChange(on ? setRule(definition, column.key) : drop(definition, "advance", column.key))}>{go}</Toggle>;
  if (beforeHiring(definition, column.key)) return <Note>Contratar siempre lo confirmas tú.</Note>;
  return <Note>{column.key === "new" ? "Para que avance solo, marca la respuesta que buscas en alguna pregunta." : "Para que avance solo, agrégale la entrevista, la checklist o la prueba. También puedes pedirlas para dejarlo salir."}</Note>;
}

function Name({ definition, column, problems, selection, onChange }: ColumnPanelProps) {
  const id = useId(), field = useRef<HTMLInputElement>(null), wrong = problems.find(problem => problem.column === column.key && !problem.piece)?.text, left = MAX_NAME - [...column.name].length, usual = isOwn(column) ? null : STAGE_KIND_LABELS[column.key as ProgressionKind];
  useEffect(() => { if (selection.fresh) { field.current?.focus({ preventScroll: true }); field.current?.select(); } }, [selection.fresh, column.key]);
  return <div className="flex flex-col gap-2">
    <label htmlFor={id} className="text-[15px] font-semibold">Nombre en tu tablero</label>
    <Input ref={field} id={id} value={column.name} maxLength={MAX_NAME} aria-invalid={!!wrong} aria-describedby={wrong ? `${id}-wrong` : `${id}-help`} onChange={event => onChange(renameColumn(definition, column.key, event.target.value))} className={cn(FIELD, "h-11")} />
    {wrong ? <Wrong id={`${id}-wrong`}>{wrong}</Wrong> : <p id={`${id}-help`} className="text-sm text-pretty text-muted-foreground">Es solo cómo la verás. Ponle el que quieras: nada más depende de él.</p>}
    {usual && column.name.trim() !== usual && <Button type="button" variant="link" className="h-9 self-start px-0 pointer-coarse:h-11" onClick={() => { onChange(renameColumn(definition, column.key, usual)); field.current?.focus({ preventScroll: true }); }}>Volver a «{usual}»</Button>}
    {left <= 10 && <p role="status" className="text-sm text-muted-foreground">{left === 1 ? "Queda 1 letra" : `Quedan ${left} letras`}</p>}
  </div>;
}

export function ColumnFoot({ definition, column, onChange, onRemoveColumn }: ColumnPanelProps) {
  const back = canMove(definition, column.key, -1), on = canMove(definition, column.key, 1);
  if (!back && !on && !isOwn(column)) return null;
  const move = (by: 1 | -1) => onChange(moveColumn(definition, column.key, indexOf(definition, column.key) + by));
  const button = "h-10 rounded-xl px-3 pointer-coarse:h-11";
  return <Foot>
    <Button type="button" variant="outline" aria-label={`Mover «${column.name}» un lugar antes`} disabled={!back} className={button} onClick={() => move(-1)}><ChevronLeft aria-hidden="true" />Antes</Button>
    <Button type="button" variant="outline" aria-label={`Mover «${column.name}» un lugar después`} disabled={!on} className={button} onClick={() => move(1)}>Después<ChevronRight aria-hidden="true" /></Button>
    {isOwn(column) && <TakeAway onClick={() => onRemoveColumn(column.key)}>Quitar columna</TakeAway>}
  </Foot>;
}
