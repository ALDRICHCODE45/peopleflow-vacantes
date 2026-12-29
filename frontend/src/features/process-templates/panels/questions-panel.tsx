import { useId, useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { rightAnswers, withRightAnswers, type ScreeningQuestionV2 } from "@/features/jobs/drafts/screening-v2/model";
import type { Definition } from "../definition";
import { MAX_QUESTIONS } from "../edit";
import { many } from "../walk";
import type { ColumnPanelProps } from "./column-panel";
import { Body, Either, Fact, Line, ListEditor, Note } from "./parts";

const MAX_PROMPT = 2000, MAX_ANSWER = 200, MAX_ANSWERS = 8;
type Choice = Exclude<ScreeningQuestionV2, { type: "open" }>;
const KINDS = [["open", "Abierta"], ["choice", "Con opciones"]] as const;
const answer = () => ({ id: crypto.randomUUID(), label: "" });
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const uses = (definition: Definition, id: string) => definition.checklist.filter(criterion => criterion.kind === "screening_answer" && same(criterion.params.question_id, id));
const or = new Intl.ListFormat("es-MX", { type: "disjunction" });

/** What a question is, without opening it: how it is answered, and what is looked for. */
function summary(question: ScreeningQuestionV2): string {
  if (question.type === "open") return "Respuesta abierta";
  const right = rightAnswers(question), wanted = question.options.filter(option => right.includes(option.id) && option.label.trim()).map(option => `«${option.label.trim()}»`);
  return wanted.length ? `Buscas ${or.format(wanted)}` : many(question.options.length, "respuesta para elegir", "respuestas para elegir");
}

export function QuestionsBody({ definition, problems, readOnly, onChange }: ColumnPanelProps) {
  const { questions } = definition, [open, setOpen] = useState<string | null>(questions.length === 1 ? questions[0].id : null);
  if (readOnly) return <Body>{questions.length === 0 ? <Note>Quien se postula no contesta preguntas.</Note> : questions.map(question =>
    <Fact key={question.id} label={question.type === "open" ? "Respuesta abierta" : question.options.map(option => option.label).join(" · ")}>{question.prompt}</Fact>)}</Body>;
  return <Body>
    <ListEditor<ScreeningQuestionV2> items={questions} idOf={question => question.id} nameOf={question => question.prompt} limit={MAX_QUESTIONS} empty="Todavía no hay preguntas. Escribe la primera."
      onChange={next => onChange({ ...definition, questions: next })}
      wrongOf={question => problems.find(problem => problem.piece === "questions" && problem.id === question.id)?.text}
      warn={question => { const used = uses(definition, question.id); return used.length ? `También se ${used.length === 1 ? "quita" : "quitan"} de tu checklist ${used.map(criterion => `«${criterion.label}»`).join(", ")}, porque ${used.length === 1 ? "usa" : "usan"} esta pregunta.` : null; }}
      onRemove={(question, index) => { const used = uses(definition, question.id); onChange({ ...definition, questions: questions.toSpliced(index, 1), checklist: definition.checklist.filter(criterion => !used.includes(criterion)) }); }}
      add={{ label: "Otra pregunta", max: MAX_PROMPT, make: prompt => ({ id: crypto.randomUUID(), type: "open", prompt }), added: question => setOpen(question.id) }}
      fold={{ noun: "Pregunta", open, onOpen: setOpen, titleOf: question => question.prompt.trim() || "Sin escribir todavía", detailOf: summary }}
      row={(question, _, change) => <>
        <Line boxed label="Pregunta" value={question.prompt} max={MAX_PROMPT} onChange={prompt => change({ ...question, prompt })} />
        <Either label="Cómo se contesta" options={KINDS} value={question.type === "open" ? "open" : "choice"}
          onChange={kind => change(kind === "open" ? { id: question.id, prompt: question.prompt, type: "open" } : { id: question.id, prompt: question.prompt, type: "single_choice_informative", options: [answer(), answer()] })} />
        {question.type !== "open" && <Answers question={question} onChange={change} />}
      </>} />
    <Note>Lo que preguntas siempre. Lo de cada puesto se agrega en su vacante.</Note>
  </Body>;
}

/** The answers to choose from. Any of the marked ones is good; the candidate never knows which. */
function Answers({ question, onChange }: { question: Choice; onChange: (question: ScreeningQuestionV2) => void }) {
  const id = useId(), right = rightAnswers(question), set = (options: Choice["options"], wanted = right) => onChange(withRightAnswers({ ...question, options }, wanted));
  return <div role="group" aria-labelledby={id} className="flex flex-col gap-2">
    <div><p id={id} className="text-sm font-medium">Respuestas</p><p className="text-sm text-pretty text-muted-foreground">Palomea las que buscas, una o varias. El candidato no lo ve.</p></div>
    <ul className="flex flex-col gap-1.5">{question.options.map((option, index) => <li key={option.id} className="flex items-center gap-1">
      <label className="-ml-2.5 grid size-10 shrink-0 cursor-pointer place-items-center rounded-xl pointer-coarse:size-11"><Checkbox aria-label={`Buscas ${option.label.trim() || `la respuesta ${index + 1}`}`} checked={right.includes(option.id)} onCheckedChange={on => set(question.options, on ? [...right, option.id] : right.filter(one => one !== option.id))} className="size-5 ring-1 ring-border ring-inset data-checked:ring-0" /></label>
      <div className="flex min-w-0 flex-1"><Line boxed label={`Respuesta ${index + 1}`} placeholder={index === 0 ? "Por ejemplo, Sí" : `Respuesta ${index + 1}`} value={option.label} max={MAX_ANSWER} onChange={label => set(question.options.with(index, { ...option, label }))} /></div>
      {question.options.length > 2 && <Button type="button" variant="ghost" aria-label={`Quitar la respuesta ${option.label || index + 1}`} className="-mr-2 size-10 rounded-xl text-muted-foreground" onClick={() => set(question.options.toSpliced(index, 1))}><X aria-hidden="true" /></Button>}
    </li>)}</ul>
    {question.options.length < MAX_ANSWERS && <Button type="button" variant="ghost" className="-ml-2.5 h-10 self-start rounded-xl px-2.5 text-primary-text" onClick={() => set([...question.options, answer()])}><Plus aria-hidden="true" />Otra respuesta</Button>}
  </div>;
}
