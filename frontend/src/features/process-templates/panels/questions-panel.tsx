import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ScreeningQuestionV2 } from "@/features/jobs/drafts/screening-v2/model";
import type { Definition } from "../definition";
import { MAX_QUESTIONS } from "../edit";
import type { ColumnPanelProps } from "./column-panel";
import { Body, Chip, Fact, Line, ListEditor, Note } from "./parts";

const MAX_PROMPT = 2000, MAX_ANSWER = 200, MAX_ANSWERS = 8;
type Choice = Exclude<ScreeningQuestionV2, { type: "open" }>;
const answer = () => ({ id: crypto.randomUUID(), label: "" });
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const uses = (definition: Definition, id: string) => definition.checklist.filter(criterion => criterion.kind === "screening_answer" && same(criterion.params.question_id, id));

export function QuestionsBody({ definition, problems, readOnly, onChange }: ColumnPanelProps) {
  const { questions } = definition;
  if (readOnly) return <Body>{questions.length === 0 ? <Note>Quien se postula no contesta preguntas.</Note> : questions.map(question =>
    <Fact key={question.id} label={question.type === "open" ? "Respuesta abierta" : question.options.map(option => option.label).join(" · ")}>{question.prompt}</Fact>)}</Body>;
  return <Body>
    <ListEditor<ScreeningQuestionV2> items={questions} idOf={question => question.id} nameOf={question => question.prompt} limit={MAX_QUESTIONS} empty="Todavía no hay preguntas. Escribe la primera."
      onChange={next => onChange({ ...definition, questions: next })}
      wrongOf={question => problems.find(problem => problem.piece === "questions" && problem.id === question.id)?.text}
      warn={question => { const used = uses(definition, question.id); return used.length ? `También se ${used.length === 1 ? "quita" : "quitan"} de tu checklist ${used.map(criterion => `«${criterion.label}»`).join(", ")}, porque ${used.length === 1 ? "usa" : "usan"} esta pregunta.` : null; }}
      onRemove={(question, index) => { const used = uses(definition, question.id); onChange({ ...definition, questions: questions.toSpliced(index, 1), checklist: definition.checklist.filter(criterion => !used.includes(criterion)) }); }}
      add={{ label: "Otra pregunta", max: MAX_PROMPT, make: prompt => ({ id: crypto.randomUUID(), type: "open", prompt }) }}
      row={(question, _, change) => <div className="flex flex-col gap-2">
        <Line label="Pregunta" value={question.prompt} max={MAX_PROMPT} onChange={prompt => change({ ...question, prompt })} />
        {question.type !== "open" && <Answers question={question} onChange={change} />}
      </div>}
      meta={(question, _, change) => <div role="group" aria-label="Cómo se contesta" className="flex w-fit rounded-xl bg-muted p-0.5">
        <Kind on={question.type === "open"} onClick={() => change({ id: question.id, prompt: question.prompt, type: "open" })}>Abierta</Kind>
        <Kind on={question.type !== "open"} onClick={() => { if (question.type === "open") change({ id: question.id, prompt: question.prompt, type: "single_choice_informative", options: [answer(), answer()] }); }}>Opciones</Kind></div>} />
    <Note>Lo que preguntas siempre. Lo de cada puesto se agrega en su vacante.</Note>
  </Body>;
}

const Kind = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: string }) =>
  <button type="button" aria-pressed={on} onClick={onClick} className="min-h-9 rounded-[10px] px-2.5 text-[13px] font-semibold text-muted-foreground outline-none hover:text-foreground focus-visible:pf-focus-outline aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-xs pointer-coarse:min-h-10">{children}</button>;

/** The answers to choose from. One of them may be the one the agency looks for; the candidate never knows which. */
function Answers({ question, onChange }: { question: Choice; onChange: (question: ScreeningQuestionV2) => void }) {
  const right = question.type === "single_choice_evaluated" ? question.correct_option_id : null;
  const [marking, setMarking] = useState(right !== null);
  const set = (options: Choice["options"], wanted: string | null) => onChange(wanted !== null && options.some(option => option.id === wanted)
    ? { id: question.id, prompt: question.prompt, type: "single_choice_evaluated", options, correct_option_id: wanted } : { id: question.id, prompt: question.prompt, type: "single_choice_informative", options });
  return <div className="flex flex-col gap-1.5 pl-2">
    <ul aria-label="Respuestas" className="flex flex-col gap-1.5">{question.options.map((option, index) => <li key={option.id} className="flex items-center gap-1">
      {marking && <input type="radio" name={`right-${question.id}`} aria-label={`Buscas ${option.label || `la respuesta ${index + 1}`}`} checked={right === option.id} onChange={() => set(question.options, option.id)} className="mx-2 size-5 shrink-0 accent-primary" />}
      <div className="min-w-0 flex-1 rounded-xl ring-1 ring-border ring-inset"><Line label={`Respuesta ${index + 1}`} placeholder={index === 0 ? "Por ejemplo, Sí" : `Respuesta ${index + 1}`} value={option.label} max={MAX_ANSWER} onChange={label => set(question.options.with(index, { ...option, label }), right)} /></div>
      {question.options.length > 2 && <Button type="button" variant="ghost" aria-label={`Quitar la respuesta ${option.label || index + 1}`} className="size-10 rounded-xl text-muted-foreground" onClick={() => set(question.options.toSpliced(index, 1), right)}><X aria-hidden="true" /></Button>}
    </li>)}</ul>
    <div className="flex flex-wrap gap-2 pt-1">
      {question.options.length < MAX_ANSWERS && <Button type="button" variant="ghost" className="h-10 rounded-xl px-2.5 text-primary-text" onClick={() => set([...question.options, answer()], right)}><Plus aria-hidden="true" />Otra respuesta</Button>}
      <Chip on={marking} onClick={() => { setMarking(!marking); if (marking) set(question.options, null); }}>Marcar la que buscas</Chip>
    </div>
  </div>;
}
