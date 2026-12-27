"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Banknote, CircleAlert, CircleCheck, FileText, Info, ListChecks, Lock, Mail, Pencil, RefreshCw, Send, ShieldCheck, UserRound, type LucideIcon } from "lucide-react";
import { CvStorageUnavailable } from "@/features/candidate-cvs/storage-unavailable";
import { failureCopy as cvFailureCopy, failureStatus as cvFailureStatus } from "@/features/candidate-cvs/feedback";
import { loadMeAction } from "@/features/identity/actions";
import { useIdentity } from "@/features/identity/identity-session";
import { applicationBadge, applicationLookupClient, refreshApplicationForJob, useApplicationForJob } from "@/features/candidate/saved/application-status";
import { applicationHref } from "@/features/saved-vacancies/workspace/application-href";
import type { IdentityResult } from "@/features/identity/model";
import { loadCvsAction } from "@/features/candidate-cvs/actions";
import type { CvFailure, CvLibrary } from "@/features/candidate-cvs/model";
import { ActionBar, ActionStatus } from "@/components/feedback/action-status";
import { dismissActionResult, notifyActionResult } from "@/components/feedback/notify";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { StateCard } from "@/components/feedback/state-card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { ChoiceList } from "@/components/ui/choice-list";
import { loadScreeningAction, submitApplicationAction } from "./actions";
import { CvPicker } from "./cv-picker";
import { UnavailableVacancyCard } from "./unavailable-vacancy";
import { ClosedWhileSigningUp } from "./closed-on-return";
import { rememberPendingApplication, takePendingApplication } from "./pending-application";
import { clearApplicationProgress, readApplicationProgress, saveApplicationProgress } from "./application-progress";
import { RecruiterApplyCard } from "./recruiter-apply-card";
import { failureCopy, uncertain } from "./feedback";
import type { ApplicationBody, ApplicationChannel, Failure, Result, Screening, Submitted } from "./model";
import { ApplicationStepper, type StepItem } from "./application-stepper";
import { ApplicationFrame, ApplicationProgress, type ApplicationJob, type ProgressRow } from "./vacancy-context";
import { FileTile } from "@/features/candidate/cvs/library";
import { formatSize, formatWord, SHORT_DATE } from "@/features/candidate/cvs/format";
import { vacancyApplicationHref } from "@/features/jobs/application/application-draft";
import { candidateAuthHref } from "@/features/identity/return-to";

import { useCountryGate } from "./country-gate";
import { cn } from "@/lib/utils";
import { EMPTY_SALARY, formatExpectedSalary, readSalary, salaryFromProfile, type SalaryDraft, type SalaryErrors } from "@/lib/expected-salary";
import { SalaryField } from "./salary-field";

type Job = ApplicationJob;
type Step = "Datos" | "CV" | "Preguntas" | "Resumen";
const noResponse = { ok: false, reason: "no_response", reference: {} } as const;
function libraryFailure(result: CvFailure): Failure {
  const reason = result.reason;
  return { ok: false, reason: reason === "unauthenticated" || reason === "wrong_role" || reason === "forbidden" || reason === "no_response" || reason === "server_error" ? reason : "unrecognized_response", reference: result.reference };
}
const answerMessages = { required: "Responde esta pregunta.", unknown_option: "Elige una opción disponible.", too_long: "Tu respuesta supera el límite de caracteres.", wrong_type: "Revisa el formato de tu respuesta." };
const STEP_INDEX: Record<Step, number> = { Datos: 0, CV: 1, Preguntas: 2, Resumen: 3 };
const APPLIED_DATE = new Intl.DateTimeFormat("es-MX", { dateStyle: "long" });
function Loading({ step = "Datos", questions = [] }: { step?: Step; questions?: readonly Screening["questions"][number][] }) {
  return <section aria-busy="true" aria-label="Formulario de postulación" className="flex min-w-0 flex-col gap-6">
    <span role="status" className="sr-only">Cargando postulación</span>
    {/* Skeleton keeps the wizard anatomy (stepper, step card), including the current questions during a schema reload. */}
    <Skeleton aria-hidden="true" className="h-11 w-full rounded-[22px] lg:h-[72px]" />
    <Card aria-hidden="true" data-pf-application-step>
      <CardHeader className="border-b"><Skeleton className="h-4 w-20" /><CardTitle><Skeleton className="h-7 w-40" /></CardTitle><CardDescription><Skeleton className="h-5 w-80 max-w-full" /></CardDescription></CardHeader>
      <CardContent className="flex flex-col gap-6">
        {step === "Datos" ? <dl className="grid gap-4 sm:grid-cols-2">{[0, 1].map(index => <div key={index} className="flex flex-col gap-1.5"><Skeleton className="h-4 w-28" /><Skeleton className="h-5 w-44 max-w-full" /></div>)}</dl> : <FieldGroup>{questions.map(question => <Field key={question.id}>
          {question.type === "open" ? <><Skeleton><FieldLabel className="invisible">{question.prompt}</FieldLabel></Skeleton><Skeleton><Textarea disabled tabIndex={-1} className="invisible min-h-32" /></Skeleton><Skeleton className="w-40"><FieldDescription>&nbsp;</FieldDescription></Skeleton></> : <FieldSet><FieldLegend variant="label"><Skeleton><span className="invisible">{question.prompt}</span></Skeleton></FieldLegend><Skeleton><ChoiceList legend={question.prompt} hideLegend disabled className="invisible" value={null} onValueChange={() => undefined} options={question.options.map(option => ({ value: option.id, title: option.label }))} /></Skeleton></FieldSet>}
        </Field>)}</FieldGroup>}
      </CardContent>
      <CardFooter className="flex-col items-stretch gap-3 border-t sm:flex-row sm:items-start">
        {step !== "Datos" && <Skeleton><Button variant="outline" disabled tabIndex={-1} className="invisible min-h-10 w-full sm:w-auto">Atrás</Button></Skeleton>}
        <div className="flex w-full justify-end sm:ml-auto sm:w-auto"><Skeleton className="w-full sm:w-auto"><Button disabled tabIndex={-1} className="invisible min-h-10 w-full sm:w-auto">Continuar</Button></Skeleton></div>
      </CardFooter>
    </Card>
  </section>;
}
/** Visible «Obligatoria» mark (design/application-flow/02); the control's `required` or the step description says it to assistive technology. */
function RequiredMark() { return <Badge variant="neutral" aria-hidden="true">Obligatoria</Badge>; }
function ResultCard({ title, description, state, tone = "neutral", icon, children }: { title: string; description: string; state: string; tone?: BadgeVariant; icon?: LucideIcon; children?: React.ReactNode }) {
  return <StateCard data-pf-application-result icon={icon ?? (tone === "danger" ? CircleAlert : Info)} tone={tone === "danger" ? "error" : tone === "neutral" ? "empty" : "info"}
    header={<Badge variant={tone}>{state}</Badge>} title={title} description={description}>
    {children}
  </StateCard>;
}
/** `channel` is passed by the entry route; without it the body omits it and the backend assumes the portal. */
export function CandidateApplicationWizard({ job, channel }: { job: Job; channel?: ApplicationChannel }) {
  const [identity, setIdentity] = useState<IdentityResult>();
  const [step, setStep] = useState<Step>("Datos");
  const [screening, setScreening] = useState<Screening>();
  const [library, setLibrary] = useState<CvLibrary>();
  const [libraryError, setLibraryError] = useState<CvFailure>();
  const [selected, setSelected] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [cvError, setCvError] = useState<string>();
  const [failure, setFailure] = useState<Failure>();
  const [notice, setNotice] = useState<string>();
  const [restored, setRestored] = useState(false);
  const [pending, setPending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState<Submitted>();
  // Set by «Editar» on the summary: Continuar on the edited step returns straight to the summary.
  const [editing, setEditing] = useState(false);
  // Null until the candidate decides something about it: what they remove must not come back from the profile.
  const [decidedSalary, setDecidedSalary] = useState<SalaryDraft | null>(null);
  const [salaryErrors, setSalaryErrors] = useState<SalaryErrors>({});
  const key = useRef<string | null>(null);
  const snapshot = useRef<ApplicationBody | null>(null);
  const locked = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusTarget = useRef<string | undefined>(undefined);
  const transition = useRef(false);
  const resultFocus = useRef(false);
  const loadingQuestions = useRef<Screening["questions"]>([]);
  function go(next: Step) { transition.current = true; setStep(next); }
  useEffect(() => {
    if (focusTarget.current) { root.current?.querySelector<HTMLElement>(`[data-question-id="${focusTarget.current}"] textarea, [data-question-id="${focusTarget.current}"] [role="radio"]`)?.focus(); focusTarget.current = undefined; }
    else if (transition.current) { heading.current?.focus(); transition.current = false; }
  }, [step, errors, screening]);
  // A submit that ends in a result state (sent, closed, already applied) moves focus to that state's heading.
  useEffect(() => {
    if (!resultFocus.current) return;
    resultFocus.current = false;
    const title = root.current?.querySelector<HTMLElement>('[data-pf-application-result] [role="heading"]');
    if (title) { title.tabIndex = -1; title.focus(); }
  });
  useEffect(() => { let active = true; void loadMeAction().catch(() => noResponse).then(result => { if (active) setIdentity(result); }); return () => { active = false; }; }, []);
  // Candidate-only reads are never made for company accounts or anonymous visitors.
  const candidate = identity?.ok && identity.data.role === "candidate" ? identity.data.user : null;
  // Pre-check (S2): an applied candidate sees the result before step 1 instead of the 409 at submit. The skeleton stays
  // while it runs so step 1 never flashes; a failed lookup opens the form and the 409 remains the final guard.
  const [lookup] = useState(applicationLookupClient);
  const existing = useApplicationForJob(job.id, lookup, !!candidate);
  const session = useIdentity();
  // S5: back from the apply gate of this vacancy as a candidate (read once). A vacancy that closed meanwhile says so.
  const [returning, setReturning] = useState(false);
  useEffect(() => { if (candidate && takePendingApplication(job.id)) setReturning(true); }, [candidate, job.id]);
  const applyHref = vacancyApplicationHref(job.id, channel);
  useEffect(() => {
    if (!candidate) return;
    let active = true;
    void Promise.all([loadScreeningAction(job.id), loadCvsAction()]).then(([form, cvs]) => {
      if (!active) return;
      if (form.ok) setScreening(form.data); else setFailure(form);
      if (cvs.ok) setLibrary(cvs.data); else { setLibraryError(cvs); if (form.ok && cvs.reason !== "storage_unavailable") setFailure(libraryFailure(cvs)); }
    }).catch(() => { if (active) setFailure(noResponse); });
    return () => { active = false; };
  }, [candidate, job.id]);
  // Progress kept from before the page went away: read once, when there is a form and a CV library to check it against.
  const progressRead = useRef(false);
  useLayoutEffect(() => {
    if (!candidate || !screening || !library || progressRead.current) return;
    progressRead.current = true;
    const progress = readApplicationProgress(candidate.id, job.id);
    if (!progress) return;
    const cvKept = library.items.some(cv => cv.id === progress.cvId);
    const sameQuestions = progress.revision === screening.questionnaire_revision;
    if (cvKept) setSelected(progress.cvId);
    if (sameQuestions) setAnswers(progress.answers);
    // Past the first step without it: a page older than this field. They never saw it, so nothing is shared for them.
    if (progress.salary || progress.step !== "Datos") setDecidedSalary(progress.salary ?? EMPTY_SALARY);
    if (progress.cvId && !cvKept) { setCvError("Ese CV ya no está en tu biblioteca. Elige otro."); go("CV"); }
    else if (!sameQuestions && screening.questions.length && (progress.step === "Preguntas" || progress.step === "Resumen")) { setNotice("Las preguntas cambiaron. Revisa tus respuestas."); go("Preguntas"); }
    else { setRestored(true); go(progress.step === "Preguntas" && !screening.questions.length ? "Resumen" : progress.step); }
  }, [candidate, screening, library, job.id]);
  useEffect(() => {
    if (sent || existing.application) { clearApplicationProgress(); return; }
    if (!candidate || !screening || (!selected && !Object.keys(answers).length && !decidedSalary)) return;
    saveApplicationProgress({ userId: candidate.id, jobId: job.id, revision: screening.questionnaire_revision, step, cvId: selected, answers, ...(decidedSalary ? { salary: decidedSalary } : {}) });
  }, [candidate, screening, selected, answers, step, sent, existing.application, job.id, decidedSalary]);
  const countryGate = useCountryGate(job, !!candidate, failure);
  const suggestedSalary = salaryFromProfile(countryGate.profile);
  const salary = decidedSalary ?? suggestedSalary;
  const expectedSalary = readSalary(salary).value;
  const steps: Step[] = screening?.questions.length === 0 ? ["Datos", "CV", "Resumen"] : ["Datos", "CV", "Preguntas", "Resumen"];
  const copy = failure ? failureCopy(failure) : undefined;
  const notAccepting = failure?.reason === "vacancy_not_accepting_applications";
  const isUncertain = !!failure && uncertain(failure) && snapshot.current !== null;
  function report(result: Failure) {
    setFailure(result);
    // The session card already says it, with the way back in.
    if (result.reason === "unauthenticated" && candidate && readApplicationProgress(candidate.id, job.id)) return;
    notifyActionResult({ key: "application-submit", type: "error", ...failureCopy(result), reference: { ...result.reference, at: new Date().toISOString() } });
  }
  async function reloadQuestions(message: string) {
    loadingQuestions.current = screening?.questions ?? [];
    go("Preguntas"); setEditing(false);
    setLoading(true); setScreening(undefined); setAnswers({}); setErrors({}); setNotice(message);
    const result = await loadScreeningAction(job.id).catch((): Result<Screening> => noResponse);
    setLoading(false);
    if (result.ok) { setScreening(result.data); go(result.data.questions.length ? "Preguntas" : "Resumen"); }
    else setFailure(result);
  }
  async function retryCvs() {
    if (locked.current) return;
    locked.current = true; setLoading(true);
    try {
      const result = await loadCvsAction().catch(() => noResponse);
      if (result.ok) { setLibrary(result.data); setLibraryError(undefined); }
      else { setLibraryError(result); if (result.reason !== "storage_unavailable") setFailure(libraryFailure(result)); }
      notifyActionResult(result.ok ? { key: "application-cvs-load", type: "success", title: "Biblioteca actualizada", description: "Ya puedes continuar con tu postulación." } : { key: "application-cvs-load", type: "error", ...cvFailureCopy(result), reference: { ...result.reference, at: new Date().toISOString() } });
    } finally { locked.current = false; setLoading(false); }
  }
  async function retryRead() {
    if (locked.current) return;
    locked.current = true; setLoading(true);
    try {
      if (!candidate) {
        const me = await loadMeAction(); setIdentity(me); setFailure(undefined);
        // Loading is not a completed action: a success clears the earlier error toast instead of adding its own.
        if (me.ok) dismissActionResult("application-load"); else notifyActionResult({ key: "application-load", type: "error", title: "No pudimos cargar tu cuenta", description: "Puedes reintentar sin enviar una postulación.", reference: { ...me.reference, at: new Date().toISOString() } });
        return;
      }
      {
        const [form, cvs] = await Promise.all([loadScreeningAction(job.id), loadCvsAction()]);
        if (form.ok) { setScreening(form.data); if (step === "Preguntas") go(form.data.questions.length ? "Preguntas" : "Resumen"); }
        if (cvs.ok) { setLibrary(cvs.data); setLibraryError(undefined); } else setLibraryError(cvs);
        const error = !form.ok ? form : !cvs.ok && cvs.reason !== "storage_unavailable" ? libraryFailure(cvs) : undefined;
        setFailure(error);
        const readFailure = !form.ok ? form : !cvs.ok ? cvs : undefined;
        const readCopy = !form.ok ? failureCopy(form) : !cvs.ok ? cvFailureCopy(cvs) : undefined;
        if (readFailure && readCopy) notifyActionResult({ key: "application-load", type: "error", ...readCopy, reference: { ...readFailure.reference, at: new Date().toISOString() } }); else dismissActionResult("application-load");
      }
    } catch { report(noResponse); }
    finally { locked.current = false; setLoading(false); }
  }
  function next() {
    const advance = (target: Step) => { if (editing || target === "Resumen") { setEditing(false); go("Resumen"); } else go(target); };
    if (step === "Datos") {
      const { errors: invalid } = readSalary(salary);
      setSalaryErrors(invalid);
      if (invalid.amount || invalid.basis) { root.current?.querySelector<HTMLElement>(invalid.amount ? "#salary-amount" : "#salary-basis button")?.focus(); return; }
      // Going on is the decision: a profile that loads later cannot add an amount they did not see.
      setDecidedSalary(salary); advance("CV"); return;
    }
    if (step === "CV") {
      if (!library?.items.some(cv => cv.id === selected)) { setCvError("Elige un CV para continuar."); root.current?.querySelector<HTMLElement>('[data-slot="choice-list"] [role="radio"], #apply-cv-upload')?.focus(); return; }
      setCvError(undefined); advance(screening?.questions.length ? "Preguntas" : "Resumen"); return;
    }
    if (step === "Preguntas" && screening) {
      const invalid: Record<string, string> = {};
      for (const question of screening.questions) {
        const value = answers[question.id]?.trim() ?? "";
        if (!value) invalid[question.id] = answerMessages.required;
        else if (question.type === "open" && Array.from(value).length > screening.limits.open_answer_max_length) invalid[question.id] = answerMessages.too_long;
        else if (question.type === "single_choice" && !question.options.some(option => option.id === value)) invalid[question.id] = answerMessages.unknown_option;
      }
      setErrors(invalid);
      if (Object.keys(invalid).length) { focusTarget.current = screening.questions.find(question => invalid[question.id])?.id; return; }
      advance("Resumen");
    }
  }
  async function submit() {
    if (locked.current || notAccepting || !screening || !selected || (!isUncertain && countryGate.blocked)) return;
    locked.current = true; setPending(true);
    const body: ApplicationBody = isUncertain && snapshot.current ? snapshot.current : { cv_id: selected, questionnaire_revision: screening.questionnaire_revision, answers: screening.questions.map(question => question.type === "open" ? { question_id: question.id, text: (answers[question.id] ?? "").trim() } : { question_id: question.id, option_id: answers[question.id] ?? "" }), ...(channel ? { channel } : {}), ...(expectedSalary ? { expected_salary: expectedSalary } : {}) };
    key.current ??= crypto.randomUUID(); snapshot.current = body; setFailure(undefined); setNotice(undefined);
    try {
      const result = await submitApplicationAction(job.id, key.current, body).catch(() => noResponse);
      resultFocus.current = true;
      if (result.ok) {
        // The page itself confirms the result (design/application-flow/02), so there is no success toast; an earlier retry toast is cleared.
        setSent(result.data); dismissActionResult("application-submit");
        // The vacancy detail reads this through the session identity's cache; refresh it so going back shows «Ya te postulaste».
        if (session.status === "ready" && session.result?.ok && session.result.data.role === "candidate") refreshApplicationForJob(session.result.data, job.id);
        return;
      }
      report(result);
      if (uncertain(result)) return;
      snapshot.current = null;
      if (result.reason === "questionnaire_changed") { key.current = crypto.randomUUID(); await reloadQuestions("Las preguntas cambiaron. Revisa tus respuestas."); }
      else if (result.reason === "invalid_answers") {
        const known = result.details?.length && result.details.every(detail => screening.questions.some(question => question.id === detail.question_id));
        if (!known) { await reloadQuestions("No pudimos validar las preguntas. Revísalas otra vez."); }
        else {
          const invalid = Object.fromEntries(result.details!.map(detail => [detail.question_id, answerMessages[detail.reason]]));
          setErrors(invalid); focusTarget.current = screening.questions.find(question => invalid[question.id])?.id; go("Preguntas");
        }
      } else if (result.reason === "cv_unavailable") {
        setSelected(""); setCvError("Ese CV ya no está en tu biblioteca. Elige otro."); setEditing(false); go("CV");
        const cvs = await loadCvsAction().catch(() => noResponse); if (cvs.ok) { setLibrary(cvs.data); setLibraryError(undefined); } else setLibraryError(cvs);
      }
    } finally { locked.current = false; setPending(false); }
  }
  const applicationsLink = <Link href="/candidato/postulaciones" className={buttonVariants({ className: "min-h-11 w-full sm:min-h-10 sm:w-auto" })}>Mis postulaciones</Link>;
  const exploreLink = <Link href="/vacantes" className={cn(buttonVariants({ variant: "outline" }), "min-h-11 w-full sm:min-h-10 sm:w-auto")}>Explorar más vacantes</Link>;
  const framed = (node: React.ReactNode, options: { closed?: boolean; stepper?: React.ReactNode } = {}) => <ApplicationFrame ref={root} job={job} closed={options.closed} stepper={options.stepper}>{node}</ApplicationFrame>;
  if (sent) return framed(<ResultCard icon={CircleCheck} title="Postulación enviada" state="Enviada" tone="info"
    description={`${job.company.name} recibió tu postulación a ${job.title} el ${APPLIED_DATE.format(new Date(sent.applied_at))}. Puedes consultarla en Mis postulaciones.`}>
    <div className="flex w-full flex-col gap-3 text-left">
      <h3 className="font-heading text-[15px] leading-[22px] font-semibold text-foreground">Qué sigue</h3>
      <ol className="flex flex-col gap-3">
        {[["La empresa revisa tu postulación", "Verá tus datos, el CV que elegiste y tus respuestas."], ["Te avisamos cuando cambie el estado", "Lo verás en la campana y en Mis postulaciones."], ["Si la empresa te escribe", "Su mensaje aparece en el detalle de tu postulación."]].map(([title, text], index) => <li key={title} className="flex gap-3">
          <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold text-foreground tabular-nums">{index + 1}</span>
          <span className="flex min-w-0 flex-col"><span className="font-medium text-foreground">{title}</span><span className="text-muted-foreground">{text}</span></span>
        </li>)}
      </ol>
    </div>
    <div className="flex w-full flex-col justify-center gap-2 sm:flex-row"><Link href={applicationHref(sent.id)} className={buttonVariants({ className: "min-h-11 w-full sm:min-h-10 sm:w-auto" })}>Ver mi postulación<ArrowRight aria-hidden="true" data-icon="inline-end" /></Link>{exploreLink}</div>
  </ResultCard>, { stepper: <ApplicationStepper steps={steps.map(name => ({ name, state: "done", status: "Listo" }))} /> });
  // A known application outranks any read failure: it is the answer to «can I apply here?».
  if (existing.application) { const badge = applicationBadge(existing.application); return framed(<ResultCard icon={Send} title="Ya te postulaste a esta vacante" state={badge.label} tone={badge.variant} description={`Te postulaste el ${APPLIED_DATE.format(new Date(existing.application.applied_at))}. Consulta el estado de tu postulación en Mis postulaciones.`}><div className="flex w-full flex-col justify-center gap-2 sm:flex-row"><Link href={applicationHref(existing.application.id)} className={buttonVariants({ className: "min-h-11 w-full sm:min-h-10 sm:w-auto" })}>Ver mi postulación</Link>{exploreLink}</div></ResultCard>); }
  if (failure?.reason === "vacancy_unavailable" && failure.vacancy) return returning ? <ClosedWhileSigningUp title={failure.vacancy.title} /> : <UnavailableVacancyCard vacancy={failure.vacancy} />;
  if (failure?.reason === "vacancy_not_accepting_applications" && returning) return framed(<ClosedWhileSigningUp title={job.title} />, { closed: true });
  if (failure?.reason === "already_applied") return framed(<ResultCard icon={Send} title="Ya te postulaste a esta vacante" state="Ya enviada" tone="info" description="Consulta tu postulación en Mis postulaciones.">{applicationsLink}</ResultCard>);
  if (failure?.reason === "vacancy_not_accepting_applications") return framed(<ResultCard icon={Lock} title="Vacante cerrada" state="Vacante cerrada" description={`${failureCopy(failure).title} No se envió tu postulación; tu CV sigue en tu biblioteca.`}><Link href="/vacantes" className={buttonVariants({ className: "min-h-11 w-full sm:min-h-10 sm:w-auto" })}>Ver otras vacantes</Link></ResultCard>, { closed: true });
  if (failure?.reason === "not_found") return <ResultCard title="Esta vacante ya no está disponible" state="No disponible" description="No puedes enviar una postulación a esta vacante. Puedes explorar otras oportunidades."><Link href="/vacantes" className={buttonVariants({ className: "min-h-11 w-full sm:min-h-10 sm:w-auto" })}>Explorar vacantes</Link></ResultCard>;
  if (!identity) return framed(<Loading />);
  // The session ended with work in progress: say it is safe instead of offering a first sign-up.
  if (failure?.reason === "unauthenticated" && candidate && readApplicationProgress(candidate.id, job.id)) return framed(<ResultCard title="Tu sesión expiró" state="Sesión requerida" tone="review" description="Guardamos tu avance en esta pestaña. Ingresa para continuar donde te quedaste."><Link href={candidateAuthHref("login", applyHref)} onClick={() => rememberPendingApplication(job.id)} className={buttonVariants({ className: "min-h-11 w-full sm:min-h-10 sm:w-auto" })}>Ingresar y continuar</Link></ResultCard>);
  // S5 gate: say why the profile helps, then sign-up (or login) with the vacancy as the candidate `next`.
  if ((!identity.ok && identity.reason === "unauthenticated") || failure?.reason === "unauthenticated") return framed(<ResultCard title="Crea tu perfil para postularte" state="Sesión requerida" tone="review" description="Así sigues el estado de tu postulación y reutilizas tu CV en otras vacantes. Te traemos de vuelta aquí al terminar."><div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row"><Link href={candidateAuthHref("registro", applyHref)} onClick={() => rememberPendingApplication(job.id)} className={buttonVariants({ className: "min-h-11 w-full sm:min-h-10 sm:w-auto" })}>Crear perfil y continuar</Link><Link href={candidateAuthHref("login", applyHref)} onClick={() => rememberPendingApplication(job.id)} className={cn(buttonVariants({ variant: "outline" }), "min-h-11 w-full sm:min-h-10 sm:w-auto")}>Ya tengo perfil · Ingresar</Link></div></ResultCard>);
  if ((identity.ok && identity.data.role === "recruiter") || failure?.reason === "wrong_role" || libraryError?.reason === "wrong_role") return <RecruiterApplyCard applyHref={applyHref} />;
  if (libraryError?.reason === "storage_unavailable") return framed(<CvStorageUnavailable retry={() => void retryCvs()} pending={loading} status={<ActionStatus id="application-cvs-status" tone="error" text={cvFailureStatus(libraryError, cvFailureCopy(libraryError))} />} statusId="application-cvs-status" />);
  if (identity.ok && identity.data.role === null) return <ResultCard title="Completa tu cuenta para postularte" state="Cuenta pendiente" tone="review" description={`Solo falta confirmar tu nombre; después sigues con ${job.title}.`}><Link href={candidateAuthHref("ingresar", applyHref)} className={buttonVariants({ className: "min-h-11 w-full sm:min-h-10 sm:w-auto" })}>Completar y continuar</Link></ResultCard>;
  if (!candidate || !library || !screening || existing.pending) {
    if ((!failure || loading) && identity.ok) return framed(<Loading step={step} questions={loadingQuestions.current} />);
    return framed(<ResultCard title="No pudimos cargar la postulación" state="Error de carga" tone="danger" description="Tus datos siguen aquí. Puedes reintentar sin enviar una postulación."><ActionBar status={<ActionStatus id="application-read-status" tone="error" text={copy?.title ?? "No pudimos cargar tu cuenta"} />}><Button disabled={loading} aria-describedby="application-read-status" className="min-h-11 w-full sm:min-h-10 sm:w-auto" onClick={() => void retryRead()}>{loading && <Spinner aria-hidden="true" data-icon="inline-start" />}Reintentar</Button></ActionBar></ResultCard>);
  }
  const cv = library.items.find(item => item.id === selected);
  const busy = pending || uploading || loading;
  const position = steps.indexOf(step);
  const questions = screening.questions;
  const answered = questions.filter(question => (answers[question.id] ?? "").trim() !== "").length;
  const openErrors = questions.filter(question => errors[question.id]);
  const stepError = step === "Preguntas" && openErrors.length ? `${openErrors.length} por ${openErrors.every(question => errors[question.id] === answerMessages.required) ? "responder" : "corregir"}` : step === "Datos" && (salaryErrors.amount || salaryErrors.basis) ? "Revisa la expectativa" : step === "Datos" && countryGate.blocked ? "Falta tu país" : undefined;
  const stepItems: StepItem[] = steps.map((name, index) => index < position
    ? { name, state: "done", status: "Listo", onSelect: busy || isUncertain ? undefined : () => go(name) }
    : index === position ? { name, state: stepError ? "error" : "current", status: stepError ?? "En curso" }
    // While editing from the summary, the steps after the edited one are still complete (but only reachable through Continuar).
    : { name, state: "todo", status: editing ? "Listo" : "Pendiente" });
  const progressRows: ProgressRow[] = [
    { key: "datos", label: "Datos", value: position > 0 || editing ? candidate.full_name : "En curso", done: position > 0 || editing },
    { key: "cv", label: "CV", value: cv?.name ?? "Pendiente", done: !!cv && (position > STEP_INDEX.CV || editing) },
    ...(questions.length ? [{ key: "preguntas" as const, label: "Preguntas", value: step === "Preguntas" || step === "Resumen" || editing ? `${answered} de ${questions.length} respondidas` : `${questions.length} ${questions.length === 1 ? "pregunta" : "preguntas"}`, done: step === "Resumen" || (editing && step !== "Preguntas") }] : []),
  ];
  const meta: Record<Step, [string, string]> = {
    Datos: ["Tus datos", "Vienen de tu cuenta de candidato. La empresa los verá tal cual."],
    CV: library.items.length ? ["Elige tu CV", "Selecciona el CV que recibirá el equipo."] : ["Sube tu CV", "Lo necesitas para postularte."],
    Preguntas: [`Preguntas de ${job.company.name}`, questions.length === 1 ? "La pregunta es obligatoria." : `Las ${questions.length} son obligatorias.`],
    Resumen: ["Revisa y envía", "Revisa tus datos, tu CV y tus respuestas antes de enviar."],
  };
  const edit = (target: Step, label: string) => <Button variant="ghost" disabled={busy} aria-label={`Editar ${label}`} className="min-h-11 shrink-0 sm:min-h-10" onClick={() => { setEditing(true); go(target); }}><Pencil aria-hidden="true" data-icon="inline-start" />Editar</Button>;
  const reviewSection = (id: string, icon: LucideIcon, title: string, action: React.ReactNode, children: React.ReactNode) => { const Icon = icon; return <section aria-labelledby={id} className="flex min-w-0 flex-col gap-2 border-t border-border/70 pt-4 first:border-t-0 first:pt-0">
    <div className="flex items-center justify-between gap-3"><h3 id={id} className="flex items-center gap-2 font-heading text-[15px] leading-[22px] font-semibold"><Icon aria-hidden="true" className="size-4 text-muted-foreground" />{title}</h3>{action}</div>
    {children}
  </section>; };
  const forwardAction = <Button disabled={busy || (step === "Resumen" && !isUncertain && countryGate.blocked)} aria-busy={pending} aria-describedby={copy ? "application-status" : undefined} className="min-h-11 w-full sm:min-h-10 sm:w-auto" onClick={() => step === "Resumen" ? void submit() : next()}>{pending ? <><Spinner aria-hidden="true" data-icon="inline-start" />Enviando…</> : step === "Resumen" ? isUncertain ? <><RefreshCw aria-hidden="true" data-icon="inline-start" />Reintentar</> : <><Send aria-hidden="true" data-icon="inline-start" />Enviar postulación</> : <>Continuar<ArrowRight aria-hidden="true" data-icon="inline-end" /></>}</Button>;
  return <ApplicationFrame ref={root} job={job} stepper={<ApplicationStepper steps={stepItems} />} progress={<ApplicationProgress rows={progressRows} />}>
    <Card data-pf-application-step aria-labelledby="application-step-title">
      <CardHeader className="border-b">
        <p className="text-xs leading-4 font-semibold text-primary-text">Paso {position + 1} de {steps.length}</p>
        <CardTitle><h2 id="application-step-title" ref={heading} tabIndex={-1} className="font-heading text-xl font-semibold tracking-tight">{meta[step][0]}</h2></CardTitle>
        <CardDescription className="max-w-prose">{meta[step][1]}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6" aria-busy={pending || undefined} inert={pending || undefined}>
        {countryGate.notice}
        {restored && !notice && <ActionStatus id="application-restored" tone="info" text="Recuperamos el avance de tu postulación. Revísalo antes de enviar." />}
        {notice && <ActionStatus id="application-notice" tone="warning" text={notice} />}
        {step === "Datos" && <>
          <dl className="grid gap-4 sm:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-1"><dt className="flex items-center gap-2 text-xs text-muted-foreground"><UserRound aria-hidden="true" className="size-4" />Nombre completo</dt><dd className="font-medium break-words">{candidate.full_name}</dd></div>
            <div className="flex min-w-0 flex-col gap-1"><dt className="flex items-center gap-2 text-xs text-muted-foreground"><Mail aria-hidden="true" className="size-4" />Correo electrónico</dt><dd className="font-medium [overflow-wrap:anywhere]">{candidate.email}</dd></div>
          </dl>
          <SalaryField job={job} value={salary} errors={salaryErrors} fromProfile={salary.amount !== "" && salary.amount === suggestedSalary.amount} onChange={value => { setDecidedSalary(value); setSalaryErrors({}); }} />
        </>}
        {step === "CV" && <CvPicker library={library} selected={selected} onSelect={value => { setSelected(value); setCvError(undefined); }} onLibrary={setLibrary} error={cvError} onBusy={setUploading} onWrongRole={setLibraryError} />}
        {step === "Preguntas" && <FieldGroup>{questions.map(question => <Field key={question.id} data-question-id={question.id} data-invalid={!!errors[question.id]}>
          {question.type === "open" ? <>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1"><FieldLabel htmlFor={`answer-${question.id}`}>{question.prompt}</FieldLabel><RequiredMark /></div>
            <Textarea id={`answer-${question.id}`} required maxLength={2 * screening.limits.open_answer_max_length} value={answers[question.id] ?? ""} aria-invalid={!!errors[question.id]} aria-describedby={`counter-${question.id} error-${question.id}`} className="min-h-32" onChange={event => { setAnswers(current => ({ ...current, [question.id]: event.target.value })); setErrors(current => ({ ...current, [question.id]: "" })); }} />
            <FieldDescription id={`counter-${question.id}`} aria-live="polite" className={cn("text-right tabular-nums", Array.from(answers[question.id] ?? "").length > screening.limits.open_answer_max_length && "font-medium text-status-danger")}>{Array.from(answers[question.id] ?? "").length} de {screening.limits.open_answer_max_length} caracteres</FieldDescription>
          </> : <>
            {/* The radiogroup keeps the prompt as its name (sr-only legend); this visible row repeats it with the mark. */}
            <div aria-hidden="true" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1"><span className="text-sm leading-snug font-medium">{question.prompt}</span><RequiredMark /></div>
            <ChoiceList legend={question.prompt} hideLegend error={errors[question.id] || undefined} value={answers[question.id] || null} options={question.options.map(option => ({ value: option.id, title: option.label }))} onValueChange={value => { setAnswers(current => ({ ...current, [question.id]: value })); setErrors(current => ({ ...current, [question.id]: "" })); }} />
          </>}
          {question.type === "open" && errors[question.id] && <FieldError id={`error-${question.id}`}>{errors[question.id]}</FieldError>}
        </Field>)}</FieldGroup>}
        {step === "Resumen" && <div className="flex flex-col gap-4">
          {reviewSection("review-datos", UserRound, "Tus datos", edit("Datos", "tus datos"), <p className="break-words"><span className="font-medium">{candidate.full_name}</span> · <span className="text-muted-foreground [overflow-wrap:anywhere]">{candidate.email}</span></p>)}
          {reviewSection("review-salary", Banknote, "Expectativa salarial", edit("Datos", "la expectativa salarial"), expectedSalary
            ? <p className="font-medium tabular-nums">{formatExpectedSalary(expectedSalary)}</p>
            : <p className="text-muted-foreground">No la compartes</p>)}
          {reviewSection("review-cv", FileText, "CV", edit("CV", "el CV"), cv && <div className="flex min-w-0 items-center gap-3"><FileTile cv={cv} size="detail" /><span className="flex min-w-0 flex-col"><span className="font-medium break-words">{cv.name}</span><span className="text-xs text-muted-foreground tabular-nums">{formatWord(cv)} · {formatSize(cv.size)} · Subido el {SHORT_DATE.format(new Date(cv.uploaded_at))}</span></span></div>)}
          {questions.length > 0 && reviewSection("review-preguntas", ListChecks, "Preguntas", edit("Preguntas", "las respuestas"), <dl className="flex flex-col gap-3">
            {questions.map(question => <div key={question.id} className="flex min-w-0 flex-col gap-0.5"><dt className="text-xs text-muted-foreground">{question.prompt}</dt><dd className="whitespace-pre-wrap break-words">{question.type === "open" ? answers[question.id]?.trim() : question.options.find(option => option.id === answers[question.id])?.label}</dd></div>)}
          </dl>)}
        </div>}
        {isUncertain && copy && <p className="text-sm text-muted-foreground">{copy.description}</p>}
      </CardContent>
      <CardFooter className="flex-col flex-wrap items-stretch gap-3 border-t sm:flex-row sm:items-start sm:[&>[data-pf-action-bar]]:min-w-0 sm:[&>[data-pf-action-bar]]:w-auto sm:[&>[data-pf-action-bar]]:flex-1 [&_[data-pf-action-bar-actions]]:min-w-0 [&_[data-pf-action-bar-actions]]:shrink [&_[data-pf-action-bar-actions]]:max-sm:w-full [&>[data-pf-action-bar]]:max-sm:flex-col [&>[data-pf-action-bar]]:max-sm:items-stretch [&_[data-pf-action-status-slot]:empty]:max-sm:hidden [&_[data-pf-action-bar-actions]]:max-sm:flex-col">
        {step === "Resumen" && <p role="group" aria-label="Destino de la postulación" className="flex w-full min-w-0 items-start gap-2 text-sm text-muted-foreground sm:basis-full">
          <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 break-words">Al enviar, <span className="font-medium text-foreground">{job.company.name}</span> recibirá tu postulación a <span className="font-medium text-foreground">{job.title}</span>: tus datos, el CV que elegiste{expectedSalary ? ", tu expectativa salarial" : ""} y tus respuestas. Tu CV se guarda como copia en esta postulación.</span>
        </p>}
        {step !== "Datos" && !isUncertain && <Button variant="outline" disabled={busy} className="min-h-11 w-full sm:min-h-10 sm:w-auto" onClick={() => go(steps[position - 1])}><ArrowLeft aria-hidden="true" data-icon="inline-start" />Atrás</Button>}
        {step === "Resumen" || copy ? <ActionBar status={copy ? <ActionStatus id="application-status" tone={failure?.reason === "questionnaire_changed" ? "warning" : "error"} text={copy.title} /> : null}>{forwardAction}</ActionBar> : <div className="flex w-full justify-end sm:ml-auto sm:w-auto">{forwardAction}</div>}
      </CardFooter>
    </Card>
  </ApplicationFrame>;
}
