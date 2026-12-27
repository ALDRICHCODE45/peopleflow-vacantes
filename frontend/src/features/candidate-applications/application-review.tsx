import type { ReactNode } from "react";
import Link from "next/link";
import { Download } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button, buttonVariants } from "@/components/ui/button";
import { FileTile } from "@/features/candidate/cvs/library";
import { formatSize, formatWord, SHORT_DATE } from "@/features/candidate/cvs/format";
import type { ProfileRead } from "@/features/candidate/profile-api";
import { cvRowActions, type Cv } from "@/features/candidate-cvs/model";
import { formatExpectedSalary, type ExpectedSalary } from "@/lib/expected-salary";
import { initials } from "@/features/client-portal/model";
import { displayPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";
import type { Screening } from "./model";

const ACTION = "-mr-2.5 min-h-11 shrink-0 px-2.5 font-medium text-primary-text sm:min-h-8";

function Row({ id, title, action, children }: { id: string; title: string; action?: ReactNode; children: ReactNode }) {
  return <section aria-labelledby={id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-1 border-t border-border/70 py-4 sm:grid-cols-[9.5rem_minmax(0,1fr)_auto]">
    <h3 id={id} className="self-center text-sm text-muted-foreground sm:self-start sm:pt-1.5">{title}</h3>
    <div className="min-w-0 break-words max-sm:col-span-full max-sm:row-start-2 sm:py-1.5">{children}</div>
    <div className="max-sm:col-start-2 max-sm:row-start-1">{action}</div>
  </section>;
}

/**
 * The last look before sending: one sheet with what the company gets, each fact once. `onEdit` goes back to a step; name and email
 * come from the account and the rest of the profile has its own page, so neither pretends to be edited here.
 */
export function ApplicationReview({ person, profile, salary, cv, questions, answers, disabled, onEdit }: {
  person: { full_name: string; email: string }; profile: ProfileRead | null; salary: ExpectedSalary | null; cv?: Cv; questions: Screening["questions"]; answers: Record<string, string>;
  disabled: boolean; onEdit: (step: "Datos" | "CV" | "Preguntas") => void;
}) {
  const edit = (step: "Datos" | "CV" | "Preguntas", what: string) => <Button type="button" variant="ghost" disabled={disabled} aria-label={`Editar ${what}`} className={ACTION} onClick={() => onEdit(step)}>Editar</Button>;
  const years = profile?.years_of_experience;
  const facts = [years && `${Number(years)} ${Number(years) === 1 ? "año" : "años"} de experiencia`, profile?.location?.label].filter(Boolean).join(" · ");
  const [download] = cv ? cvRowActions(cv) : [];
  return <div className="flex min-w-0 flex-col">
    <div className="flex min-w-0 items-center gap-4 pb-5">
      <Avatar aria-hidden="true" className="size-14"><AvatarFallback className="bg-brand-selected text-lg font-semibold text-brand-selected-foreground">{initials(person.full_name)}</AvatarFallback></Avatar>
      <div className="min-w-0">
        <p className="font-heading text-lg leading-6 font-semibold break-words">{person.full_name}</p>
        {profile?.professional_title && <p className="text-sm break-words">{profile.professional_title}</p>}
        <p className="flex flex-wrap gap-x-3 text-sm text-muted-foreground"><span className="[overflow-wrap:anywhere]">{person.email}</span>{profile?.phone && <span className="whitespace-nowrap tabular-nums">{displayPhone(profile.phone)}</span>}</p>
      </div>
    </div>
    <Row id="review-profile" title="Tu perfil" action={<Link href="/candidato/perfil" className={cn(buttonVariants({ variant: "ghost" }), ACTION)}>Ver perfil</Link>}>
      {facts && <p className="font-medium">{facts}</p>}
      <p className="text-sm text-pretty text-muted-foreground">{facts ? "También tus estudios, habilidades e idiomas." : "Tu experiencia, estudios, habilidades, idiomas, teléfono y ubicación, si los llenaste."}</p>
    </Row>
    <Row id="review-salary" title="Expectativa salarial" action={edit("Datos", "la expectativa salarial")}>
      {salary ? <p className="font-medium tabular-nums">{formatExpectedSalary(salary)}</p> : <p className="text-muted-foreground">No la compartes</p>}
    </Row>
    {cv && <Row id="review-cv" title="CV" action={edit("CV", "el CV")}>
      <div className="flex min-w-0 items-center gap-3"><FileTile cv={cv} size="detail" />
        <div className="min-w-0"><p className="font-medium [overflow-wrap:anywhere]">{cv.name}</p>
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground tabular-nums">{formatWord(cv)} · {formatSize(cv.size)} · Subido el {SHORT_DATE.format(new Date(cv.uploaded_at))}
            {/* The last chance to notice that it is the wrong file. */}
            {download && <a href={download.href} aria-label={`Descargar ${cv.name}`} className="inline-flex min-h-8 items-center gap-1 font-medium text-primary-text underline-offset-4 outline-none hover:underline focus-visible:pf-focus-outline max-sm:min-h-11"><Download aria-hidden="true" className="size-3.5" />{download.label}</a>}</p></div></div>
    </Row>}
    {questions.length > 0 && <Row id="review-preguntas" title={questions.length === 1 ? "Tu respuesta" : "Tus respuestas"} action={edit("Preguntas", "las respuestas")}>
      <dl className="flex flex-col gap-3.5">{questions.map(question => <div key={question.id} className="flex min-w-0 flex-col gap-0.5"><dt className="text-sm text-muted-foreground">{question.prompt}</dt>
        <dd className="font-medium whitespace-pre-wrap break-words">{question.type === "open" ? answers[question.id]?.trim() : question.options.find(option => option.id === answers[question.id])?.label}</dd></div>)}</dl>
    </Row>}
  </div>;
}
