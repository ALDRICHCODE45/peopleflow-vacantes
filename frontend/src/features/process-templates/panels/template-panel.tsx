import { useEffect, useLayoutEffect, useRef } from "react";
import { ArrowLeft, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { asks, nextOf } from "../automations";
import { hasInterview, type Column, type Definition } from "../definition";
import { columnOf, isOwn } from "../edit";
import { columnIcon, PIECE_ICONS } from "../icons";
import type { PanelProps, Selection } from "../selection";
import { AdvanceBody, ApprovalBody, NoticeBody } from "./automation-panels";
import { ColumnBody, ColumnFoot } from "./column-panel";
import { Elsewhere, isElsewhere } from "./elsewhere";
import { ChecklistBody, ClientBody, PortalBody, DeliveredBody, InterviewBody, MaxDaysBody, NeedsBody, PieceFoot, PsychometricBody, SubstatesBody } from "./piece-panels";
import { QuestionsBody } from "./questions-panel";

const BODIES = { column: ColumnBody, approval: ApprovalBody, questions: QuestionsBody, checklist: ChecklistBody, psychometric: PsychometricBody, max_days: MaxDaysBody, substates: SubstatesBody, needs: NeedsBody, delivered: DeliveredBody, client: ClientBody, portal: PortalBody, interview: InterviewBody, advance: AdvanceBody, notice: NoticeBody };

function titleOf(definition: Definition, column: Column, piece: Selection["piece"]): [title: string, detail: string] {
  switch (piece) {
    case "column": return [column.name.trim() || "Sin nombre", column.key === "new" ? "Siempre va primero" : column.key === "placement" ? "Siempre va al final" : isOwn(column) ? "Columna tuya" : "Se renombra y se mueve"];
    case "approval": return ["Lo que diga el encargado", `En «${column.name}»`];
    case "questions": return ["Preguntas al postularse", "Las contesta cada candidato"];
    case "checklist": return ["Checklist", "La misma en todas las columnas que la revisan"];
    case "psychometric": return ["Prueba psicométrica", column.key === "new" ? "Se manda al postularse" : `Se manda al llegar a «${column.name}»`];
    case "max_days": return ["Tiempo máximo", `En «${column.name}»`];
    case "substates": return [`Pasos de «${column.name}»`, "Para saber en qué va cada quien"];
    case "needs": return ["Para salir de aquí", `De «${column.name}» a «${nextOf(definition, column.key)?.name}»`];
    case "delivered": return ["Tu entrega", `Cuenta al llegar a «${columnOf(definition, definition.delivered_in)?.name}»`];
    case "client": return ["Lo que pasa con tu cliente", "Con lo que empieza cada envío"];
    case "portal": return ["Lo que ve tu cliente", "En su portal, cuando quiera entrar"];
    case "interview": return hasInterview(column, definition) ? [`Entrevista en «${column.name}»`, "Así empieza cada una que agendes desde aquí"] : ["Cómo son las entrevistas", "Con lo que se abre cada una"];
    case "advance": return [column.purpose === "client_approval" ? "Lo que diga tu cliente" : asks(column) ? "Lo que diga el encargado" : "Avanza solo", `De «${column.name}» a «${nextOf(definition, column.key)?.name}»`];
    case "notice": return ["Avisar", `Cuando alguien llega a «${column.name}»`];
  }
}

export function TemplatePanel(props: PanelProps) {
  const { definition, selection, readOnly, vacancy, onClose } = props, { piece, fresh, from, top } = selection, elsewhere = vacancy !== undefined && isElsewhere(piece);
  const heading = useRef<HTMLHeadingElement>(null), body = useRef<HTMLDivElement>(null), column = columnOf(definition, selection.column);
  useEffect(() => { if (!fresh) heading.current?.focus({ preventScroll: true }); }, [piece, selection.column, fresh]);
  // Back where they were, and not at the beginning.
  useLayoutEffect(() => { if (top && body.current) body.current.scrollTop = top; }, [selection, top]);
  if (!column) return null;
  const back = from && (() => props.onSelect(from)), deeper = (next: Selection) => props.onSelect({ ...next, from: { ...selection, fresh: undefined, top: body.current?.scrollTop } });
  const [title, detail] = titleOf(definition, column, piece), Icon = piece === "column" ? columnIcon(column) : PIECE_ICONS[piece], Content = BODIES[piece];
  return <>
    <header className={cn("flex shrink-0 items-center gap-3 border-b border-border py-3.5 pr-2.5", back ? "pl-2" : "pl-4.5")}>
      {back ? <Button type="button" variant="ghost" aria-label={`Regresar a «${titleOf(definition, columnOf(definition, from.column) ?? column, from.piece)[0]}»`} onClick={back} className="size-10 rounded-xl pointer-coarse:size-11"><ArrowLeft aria-hidden="true" className="size-5" /></Button>
      : <span aria-hidden="true" className="grid size-10.5 shrink-0 place-items-center rounded-2xl bg-brand-selected text-brand-selected-foreground"><Icon className="size-5" /></span>}
      <div className="min-w-0 flex-1"><h2 ref={heading} tabIndex={-1} className="text-[17px] leading-snug font-semibold wrap-anywhere outline-none">{title}</h2><p className="text-sm leading-snug text-muted-foreground">{detail}</p></div>
      <Button type="button" variant="ghost" aria-label="Cerrar" onClick={onClose} className="size-10 rounded-xl pointer-coarse:size-11"><X aria-hidden="true" className="size-5" /></Button>
    </header>
    {/* Each thing opens from its beginning, and keeps nothing of the one before. */}
    <div ref={body} key={`${piece}:${column.key}`} className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain"><Content {...props} onSelect={deeper} readOnly={readOnly || elsewhere} column={column} />{elsewhere && <Elsewhere piece={piece} vacancy={vacancy.id} />}</div>
    {!readOnly && (piece === "column" ? <ColumnFoot {...props} column={column} /> : <PieceFoot {...props} onClose={back ?? onClose} column={column} />)}
  </>;
}
