"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { cn } from "cn";
import { es } from "date-fns/locale";
import { ArrowLeft, Building2, CalendarDays, Check, ChevronDown, Eye, Lock, Send, X, Zap } from "lucide-react";
import { Unfold } from "@/components/motion/unfold";
import { isUnreadable } from "@/components/feedback/unreadable";
import { ActionStatus } from "@/components/feedback/action-status";
import { notifyActionResult } from "@/components/feedback/notify";
import { StateCard } from "@/components/feedback/state-card";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ChoiceList } from "@/components/ui/choice-list";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { longDay } from "@/features/client-portal/dates";
import { givenName, listNames } from "@/features/client-portal/model";
import { PersonAvatar } from "@/features/client-portal/ui/parts";
import type { Board, Participation } from "@/features/pipeline-movement/model";
import type { Criterion, Mark } from "@/features/vacancy-checklist/model";
import { loadContactsAction } from "@/features/clients/actions";
import type { ClientSettings } from "@/features/process-templates/model";
import { loadVacancySettingsAction } from "@/features/process-templates/actions";
import { loadPreviewAction, sendBatchAction } from "../actions";
import { formatExpectedSalary } from "@/lib/expected-salary";
import { dueDate, effectiveTarget, newDraft, nextAfter, previewGroup, problems, REJECTED_TEXT, salaryCurrency, salaryText, sendBody, stagePlan, suggestedMessage, today, type Draft, type Problem } from "../compose";
import type { Contact, Known, Overview } from "../model";
import { ContactsField } from "./contacts-field";
import { ClientPreview, type Shown } from "./preview";
import { reach } from "@/features/clients/reach";
import { together } from "@/lib/reads/together";

type Props = {
  vacancyId: string; title: string; board: Board; overview: Overview; items: Participation[]; criteria: readonly Criterion[]; marks: readonly Mark[];
  agency: string; recruiter: string; onClose: () => void; onSent: (moved: boolean) => void;
};

export function SendDialog(props: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const sending = useRef(false);
  // What the client may see is private: nothing is written nor sent before knowing what this vacancy says.
  const [clientSettings, setClientSettings] = useState<ClientSettings | null>(null);
  const [awaits, setAwaits] = useState<ReadonlySet<string>>(new Set());
  const [settingsFailed, setSettingsFailed] = useState(false);
  const live = useRef(true);
  const loadSettings = () => {
    setSettingsFailed(false);
    void reach(together(loadVacancySettingsAction, props.vacancyId)).then(result => {
      if (!live.current) return;
      if (result.ok) { setClientSettings(result.data.settings.client); setAwaits(new Set(Object.entries(result.data.settings.columns).filter(([, column]) => column.purpose === "client_approval").map(([stage]) => stage))); }
      else setSettingsFailed(true);
    });
  };
  useEffect(() => {
    live.current = true;
    if (props.overview.client) loadSettings();
    return () => { live.current = false; };
    // The dialog is mounted once per send.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const content = () => {
    if (!props.overview.client) return <NoClient {...props} heading={heading} />;
    if (settingsFailed) return <><Head heading={heading} title="Enviar al cliente" detail={props.title} onClose={props.onClose} />
      <div className="p-5 lg:p-7"><StateCard icon={Building2} tone="error" title="No pudimos preparar el envío" description="Nos falta saber qué ve tu cliente en esta vacante. No se ha mandado nada."><Button className="h-10 self-start" onClick={loadSettings}>Reintentar</Button></StateCard></div></>;
    if (!clientSettings) return <><Head heading={heading} title="Enviar al cliente" detail={props.title} onClose={props.onClose} />
      <div className="flex flex-1 items-center justify-center"><Spinner className="size-6" aria-label="Preparando el envío" /></div></>;
    return <Composer {...props} client={props.overview.client} heading={heading} sending={sending} clientSettings={clientSettings} awaits={awaits} />;
  };
  return <Dialog open onOpenChange={open => { if (!open && !sending.current) props.onClose(); }}>
    <DialogContent showCloseButton={false} initialFocus={heading}
      className="flex h-dvh w-full max-w-none flex-col gap-0 overflow-clip rounded-none p-0 text-[15px] sm:max-w-none lg:h-[min(52.5rem,calc(100dvh-3rem))] lg:w-[calc(100vw-3rem)] lg:max-w-[67.5rem] lg:rounded-3xl">
      {content()}
    </DialogContent>
  </Dialog>;
}

function Head({ heading, title, detail, onClose }: { heading: React.RefObject<HTMLHeadingElement | null>; title: string; detail: string; onClose: () => void }) {
  return <div className="flex flex-none items-start gap-3 px-5 pt-4 pb-3 lg:pt-5 lg:pr-3 lg:pl-7">
    <div className="min-w-0 flex-1"><DialogTitle ref={heading} tabIndex={-1} className="text-lg leading-snug font-semibold break-words outline-none">{title}</DialogTitle><DialogDescription className="text-pretty">{detail}</DialogDescription></div>
    <Button type="button" variant="ghost" size="icon" className="size-10" aria-label="Cerrar" onClick={onClose}><X aria-hidden="true" /></Button>
  </div>;
}

function NoClient({ vacancyId, title, heading, onClose }: Props & { heading: React.RefObject<HTMLHeadingElement | null> }) {
  return <><Head heading={heading} title="Enviar al cliente" detail={title} onClose={onClose} />
    <div className="p-5 lg:p-7"><StateCard icon={Building2} tone="info" title="Falta decir quién pidió esta vacante" description="Los candidatos se mandan a los contactos del cliente o del área que la pidió. Agrégalo en la vacante y vuelve a intentar.">
      <Link href={`/empresa/vacantes/borradores/${vacancyId}`} className={cn(buttonVariants(), "h-10 self-start")}>Editar la vacante</Link></StateCard></div></>;
}

function Section({ title, hint, children, id }: { title: string; hint?: string; children: ReactNode; id?: string }) {
  return <section aria-labelledby={id} className="flex flex-col gap-2.5"><div><h3 id={id} className="text-[15px] font-semibold">{title}</h3>{hint && <p className="text-sm text-pretty text-muted-foreground">{hint}</p>}</div>{children}</section>;
}

function Composer({ vacancyId, title, board, overview, client, items, criteria, marks, agency, recruiter, onClose, onSent, heading, sending, clientSettings, awaits }: Props & { client: NonNullable<Overview["client"]>; heading: React.RefObject<HTMLHeadingElement | null>; sending: React.RefObject<boolean>; clientSettings: ClientSettings; /** The columns where the client is waited for. */ awaits: ReadonlySet<string> }) {
  const base = useId();
  const [draft, setDraft] = useState<Draft>(() => newDraft(crypto.randomUUID(), clientSettings));
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [contactsFailed, setContactsFailed] = useState(false);
  const [known, setKnown] = useState<Known[]>([]);
  const [shown, setShown] = useState<Shown>(items.length > 1 ? { page: "group" } : { page: "candidate", id: items[0].id });
  const [open, setOpen] = useState<string | null>(items[0].id);
  const [previewing, setPreviewing] = useState(false);
  const [choosingStage, setChoosingStage] = useState(false);
  const [checked, setChecked] = useState(false);
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ text: string; people?: string[] } | null>(null);
  const form = useRef<HTMLDivElement>(null);
  const set = (next: Partial<Draft>) => { setDraft(old => ({ ...old, ...next })); setFailure(null); };
  const setFor = (key: "notes" | "starts" | "salaries", id: string, value: string) => { setDraft(old => ({ ...old, [key]: { ...old[key], [id]: value } })); setFailure(null); setShown({ page: "candidate", id }); };

  const loadContacts = () => {
    setContactsFailed(false);
    void reach(together(loadContactsAction, client.id)).then(result => {
      if (!result.ok) return setContactsFailed(true);
      setContacts(result.data);
      // With one contact there is nothing to choose.
      if (result.data.length === 1) setDraft(old => old.contacts.length ? old : { ...old, contacts: [result.data[0].id] });
    });
  };
  const ids = items.map(item => item.id).join(","), live = useRef(true);
  const [previewFailed, setPreviewFailed] = useState(false), [readingPreview, setReadingPreview] = useState(false);
  const loadPreview = () => {
    setReadingPreview(true);
    void reach(together(loadPreviewAction, vacancyId, ids.split(","))).then(result => {
      if (!live.current) return;
      setReadingPreview(false); setPreviewFailed(!result.ok);
      if (result.ok) setKnown(result.data);
    });
  };
  useEffect(() => {
    live.current = true;
    loadContacts();
    loadPreview();
    return () => { live.current = false; };
    // The dialog is mounted once per send.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const chosen = (contacts ?? []).filter(contact => draft.contacts.includes(contact.id));
  const message = draft.message ?? suggestedMessage(chosen, items, title);
  const reader = chosen.length ? givenName(chosen[0].full_name) : "el cliente";
  const plan = useMemo(() => stagePlan(board, items, awaits), [board, items, awaits]);
  // Somebody written and not saved would be left out without a word.
  const missing = (): Problem[] => writing ? [{ field: "contacts", text: "Guarda a la persona que estás escribiendo, o cancela." }, ...problems(draft, contacts ?? [], items, plan, message).filter(entry => entry.field !== "contacts")] : problems(draft, contacts ?? [], items, plan, message);
  const wrong = checked ? missing() : [];
  const problem = (field: Problem["field"], participation?: string) => wrong.find(entry => entry.field === field && entry.participation === participation)?.text;
  const target = effectiveTarget(plan, draft.target);
  const group = previewGroup(draft, items, known, message, title, recruiter, criteria, marks);
  const many = items.length > 1;

  async function submit() {
    setChecked(true);
    const found = missing();
    if (found.length) {
      if (found[0].participation) setOpen(found[0].participation);
      if (found[0].field === "stage" && plan.kind === "same") setChoosingStage(true);
      setPreviewing(false);
      // After the paint that shows the error, so that what receives the focus exists.
      requestAnimationFrame(() => {
        const block = form.current?.querySelector<HTMLElement>(`[data-field="${found[0].field}"]`);
        block?.scrollIntoView({ block: "center", behavior: "smooth" });
        block?.querySelector<HTMLElement>("input,textarea,[role=checkbox],[role=radio],button")?.focus({ preventScroll: true });
      });
      return;
    }
    const body = sendBody(draft, overview, items, plan, message, criteria, marks);
    if (!body) return;
    setBusy(true); sending.current = true; setFailure(null);
    const result = await reach(sendBatchAction(vacancyId, body));
    setBusy(false); sending.current = false;
    // `batch_exists` is this same send, which had arrived before the text was edited: nothing else can own its id.
    if (result.ok || result.code === "batch_exists") {
      const who = listNames(chosen.map(contact => givenName(contact.full_name)));
      notifyActionResult({ key: "client-send", type: "success", person: many ? undefined : items[0].candidate.full_name, title: `${who} ya ${chosen.length > 1 ? "pueden" : "puede"} ver a ${many ? `${items.length} candidatos` : givenName(items[0].candidate.full_name)}`, description: `Aquí mismo vas a ver cuando ${chosen.length > 1 ? "abran el enlace y qué responden" : "abra el enlace y qué responde"}.` });
      return onSent(target !== undefined);
    }
    if (result.rejected?.length) {
      const people = result.rejected.map(entry => `${items.find(item => item.id === entry.participation_id)?.candidate.full_name ?? "Un candidato"} ${REJECTED_TEXT[entry.reason] ?? "no se puede enviar"}`);
      return setFailure({ text: "No se envió a nadie, para que el cliente no reciba un grupo incompleto.", people });
    }
    setFailure({ text: failureText(result.code) });
  }

  const share = (key: keyof Draft["share"], label: string, detail: string, on = draft.share[key]) => <label className="flex min-h-14 cursor-pointer items-center gap-4 px-4 py-2 not-first:border-t not-first:border-border">
    <span className="min-w-0 flex-1"><span className="block font-medium">{label}</span><span className="block text-sm text-pretty text-muted-foreground">{detail}</span></span>
    <Switch checked={on} onCheckedChange={value => { set({ share: { ...draft.share, [key]: value }, ...(key === "salary" ? { consent: false } : {}) }); setShown(old => old.page === "candidate" ? old : { page: "candidate", id: open ?? items[0].id }); }} />
  </label>;

  return <div className="flex min-h-0 flex-1">
    <div className={cn("flex min-h-0 min-w-0 flex-1 flex-col", previewing && "max-lg:hidden")}>
      <Head heading={heading} title={`Enviar a ${client.name}`} detail={many ? `${items.length} candidatos para ${title}` : `${items[0].candidate.full_name}, para ${title}`} onClose={onClose} />
      <div ref={form} className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto overscroll-contain px-5 pt-2 pb-7 lg:px-7">
        <div data-field="contacts"><Section title="Quién lo recibe"><ContactsField onWriting={setWriting} client={client} contacts={contacts} failed={contactsFailed} chosen={draft.contacts} error={problem("contacts")} onChoose={ids => set({ contacts: ids })} onRetry={loadContacts}
          onAdded={contact => { setContacts(old => [...(old ?? []), contact]); set({ contacts: [...draft.contacts, contact.id] }); }} /></Section></div>

        <div data-field="message"><Section title="Tu mensaje" id={`${base}-message`}>
          <Textarea aria-labelledby={`${base}-message`} maxLength={2000} value={message} aria-invalid={Boolean(problem("message"))} onFocus={() => { if (many) setShown({ page: "group" }); }} onChange={event => { set({ message: event.target.value }); if (many) setShown({ page: "group" }); }} className="min-h-22 resize-none text-[15px] md:text-[15px]" />
          {problem("message") && <FieldError>{problem("message")}</FieldError>}</Section></div>

        <Section title={many ? "Por qué los recomiendas" : "Por qué lo recomiendas"} hint={many ? "Es lo primero que se lee de cada persona. Se ven en este orden." : "Es lo primero que se lee"}>
          <Accordion value={open ? [open] : []} onValueChange={value => { const next = value[0] ? String(value[0]) : null; setOpen(next); if (next) setShown({ page: "candidate", id: next }); }}>
            {items.map(item => <AccordionItem key={item.id} value={item.id}>
              <AccordionTrigger className="items-center gap-3 py-3 hover:no-underline focus-visible:pf-focus-outline-inset"><PersonAvatar name={item.candidate.full_name} size="sm" /><span className="min-w-0 flex-1"><span className="block text-[15px]">{item.candidate.full_name}</span>{open !== item.id && <span className="block truncate text-sm font-normal text-muted-foreground">{draft.notes[item.id]?.trim() || "Sin nota todavía"}</span>}</span></AccordionTrigger>
              <AccordionContent className="flex flex-col gap-4 px-4 pb-4" data-field={problem("salary", item.id) ? "salary" : undefined}>
                <Labelled id={`${base}-note-${item.id}`} label={`Tu nota sobre ${givenName(item.candidate.full_name)}`}><Textarea id={`${base}-note-${item.id}`} maxLength={2000} value={draft.notes[item.id] ?? ""} onChange={event => setFor("notes", item.id, event.target.value)} placeholder="Qué ha hecho que le sirva a este cliente" className="min-h-20 resize-none bg-card text-[15px] md:text-[15px]" /></Labelled>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Labelled id={`${base}-start-${item.id}`} label="Cuándo puede empezar" optional><Input id={`${base}-start-${item.id}`} className="h-10 bg-card" maxLength={60} autoComplete="off" value={draft.starts[item.id] ?? ""} onChange={event => setFor("starts", item.id, event.target.value)} placeholder="En 2 semanas" /></Labelled>
                  {draft.share.salary && <Labelled id={`${base}-pay-${item.id}`} label={`Espera ganar al mes (${salaryCurrency(item)})`}>
                    <Input id={`${base}-pay-${item.id}`} className="h-10 bg-card tabular-nums" inputMode="decimal" autoComplete="off" maxLength={14} aria-invalid={Boolean(problem("salary", item.id))} aria-describedby={item.expected_salary || isUnreadable(item.unreadable, "expected_salary") ? `${base}-said-${item.id}` : undefined} value={salaryText(draft, item)} onChange={event => setFor("salaries", item.id, event.target.value)} placeholder="32,000" />
                    {item.expected_salary ? <p id={`${base}-said-${item.id}`} className="text-xs text-muted-foreground">Lo indicó al postularse: {formatExpectedSalary(item.expected_salary)}</p> : isUnreadable(item.unreadable, "expected_salary") ? <p id={`${base}-said-${item.id}`} className="text-xs text-muted-foreground">Lo indicó al postularse: no disponible</p> : null}
                    {problem("salary", item.id) && <FieldError>{problem("salary", item.id)}</FieldError>}
                  </Labelled>}
                </div>
              </AccordionContent>
            </AccordionItem>)}
          </Accordion>
        </Section>

        <Section title="Qué puede ver">
          <div className="overflow-hidden rounded-2xl ring-1 ring-border">
            {criteria.length > 0 && share("checklist", "Requisitos de la vacante", many ? "Cuáles cumple cada persona" : "Cuáles cumple")}
            {criteria.length > 0 && draft.share.checklist && marks.some(mark => mark.note && items.some(item => item.id === mark.participation_id)) && share("notes", "Tus notas de los requisitos", "Las escribiste para tu equipo. Revísalas en la vista previa")}
            {share("cv", "CV", "Puede traer su teléfono y su correo escritos adentro")}
            {share("salary", many ? "Sueldo que esperan" : "Sueldo que espera", `${many ? "Pídeles" : "Pídele"} permiso por escrito antes de mostrarlo`)}
            {share("contact", "Teléfono y correo", draft.share.contact ? "Podrá buscarlos sin pasar por ti" : "Ocultos: tú coordinas el contacto")}
          </div>
        </Section>

        <Section title="Para cuándo necesitas respuesta" id={`${base}-due`}>
          <DueChips labelledBy={`${base}-due`} draft={draft} set={set} /></Section>

        <Section title="Antes de enviar">
          <div data-field="stage" className={cn("overflow-hidden rounded-2xl ring-1 ring-border", problem("stage") && "ring-destructive")}>
            {plan.kind === "same"
              ? <><button type="button" aria-expanded={choosingStage} onClick={() => setChoosingStage(value => !value)} className="flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left outline-none hover:bg-muted focus-visible:pf-focus-outline-inset">
                  <span className="min-w-0 flex-1"><span className="block text-sm text-muted-foreground">{target === plan.current ? many ? "Al enviar, se quedan en" : "Al enviar, se queda en" : many ? "Al enviar, pasan a" : "Al enviar, pasa a"}</span><span className="block font-semibold break-words">{board.stages.find(stage => stage.id === target)?.name ?? "Elige una etapa"}</span></span>
                  <span className="text-sm font-semibold text-primary-text">Cambiar</span><ChevronDown aria-hidden="true" className={cn("size-4 text-primary-text transition-transform motion-reduce:transition-none", choosingStage && "rotate-180")} /></button>
                  <Unfold open={choosingStage}>{choosingStage && <ChoiceList className="border-t border-border [&_[data-slot=choice-list]]:rounded-none [&_[data-slot=choice-list]]:shadow-none" legend="Etapa al enviar" hideLegend value={target ?? null} onValueChange={value => set({ target: value })}
                    options={plan.choices.map(choice => ({ value: choice.id, title: choice.name, description: choice.detail, disabled: choice.blocked, disabledReason: choice.blocked ? choice.detail : undefined }))} />}</Unfold></>
              : <p className="px-4 py-3"><span className="block text-sm text-muted-foreground">Al enviar</span><span className="font-semibold">{plan.stays ? `Quien ya está en «${plan.stays}» se queda ahí, y los demás pasan a su siguiente etapa` : "Cada uno pasa a su siguiente etapa"}</span><span className="block text-sm text-muted-foreground">Vienen de etapas distintas. Si quieres elegir otra, envíalos por separado.</span></p>}
            {target !== undefined && <Advance board={board} stage={plan.kind === "same" ? target : null} reader={reader} many={many} autoAdvance={draft.autoAdvance} onToggle={value => set({ autoAdvance: value })} />}
          </div>
          {problem("stage") && <FieldError>{problem("stage")}</FieldError>}
          <label data-field="consent" className={cn("mt-1 flex cursor-pointer items-start gap-3 rounded-2xl bg-muted px-4 py-3.5 leading-normal", problem("consent") && "ring-[1.5px] ring-destructive")}>
            <Checkbox className="mt-0.5 size-5 border-control-edge bg-card" checked={draft.consent} aria-invalid={Boolean(problem("consent"))} onCheckedChange={value => set({ consent: value })} />
            <span>{consentText(items, client.name, draft.share.salary)}</span></label>
          {problem("consent") && <FieldError>{problem("consent")}</FieldError>}
        </Section>
      </div>
      <div className="flex flex-none flex-col gap-2.5 border-t border-border px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:px-7">
        {failure && <div role="alert" className="flex flex-col gap-1 text-sm"><ActionStatus id={`${base}-failure`} tone="error" text={failure.text} />{failure.people && <ul className="list-disc pl-10">{failure.people.map(person => <li key={person}>{person}</li>)}</ul>}</div>}
        <div className="flex gap-2.5 lg:justify-end">
          <Button type="button" variant="outline" className="h-12 flex-1 lg:hidden" onClick={() => setPreviewing(true)}><Eye aria-hidden="true" data-icon="inline-start" />Vista previa</Button>
          <Button type="button" variant="outline" className="h-11 px-4 max-lg:hidden" disabled={busy} onClick={onClose}>Cancelar</Button>
          <Button type="button" className="h-12 flex-1 lg:h-11 lg:flex-none lg:px-5" disabled={busy} aria-busy={busy} onClick={() => void submit()}>{busy ? <Spinner aria-hidden="true" data-icon="inline-start" /> : <Send aria-hidden="true" data-icon="inline-start" />}{busy ? "Enviando" : failure && !failure.people ? "Reintentar" : many ? `Enviar ${items.length} candidatos` : "Enviar"}</Button>
        </div>
      </div>
    </div>
    <aside className={cn("min-h-0 flex-col bg-muted p-4 lg:flex lg:w-[27rem] lg:flex-none lg:border-l lg:border-border lg:px-6 lg:pt-4 lg:pb-6", previewing ? "flex w-full" : "hidden")}>
      <Button type="button" variant="ghost" className="mb-1 h-11 self-start lg:hidden" onClick={() => setPreviewing(false)}><ArrowLeft aria-hidden="true" data-icon="inline-start" />Volver al envío</Button>
      {previewFailed && <div role="alert" className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-card px-4 py-3 ring-1 ring-border"><p className="min-w-0 flex-1 basis-52 text-sm text-pretty"><b className="font-semibold">Esta vista está incompleta.</b> No pudimos cargar todos sus datos. {reader === "el cliente" ? "El cliente" : reader} sí verá los que elegiste compartir.</p>
        <Button type="button" variant="outline" className="h-10 max-lg:h-11" disabled={readingPreview} aria-busy={readingPreview} onClick={loadPreview}>{readingPreview && <Spinner aria-hidden="true" data-icon="inline-start" />}Cargar otra vez</Button></div>}
      <ClientPreview group={group} agency={agency} reader={reader} shown={shown} onShow={next => { setShown(next); if (next.page === "candidate") setOpen(next.id); }} className="flex-1" />
    </aside>
  </div>;
}

const Labelled = ({ id, label, optional, children }: { id: string; label: string; optional?: boolean; children: ReactNode }) => <div className="flex min-w-0 flex-col gap-1.5"><label htmlFor={id} className="text-sm font-medium">{label}{optional && <span className="font-normal text-muted-foreground"> Opcional</span>}</label>{children}</div>;

/** What happens on its own when the client approves, said before it happens. */
function Advance({ board, stage, reader, many, autoAdvance, onToggle }: { board: Board; stage: string | null; reader: string; many: boolean; autoAdvance: boolean; onToggle: (value: boolean) => void }) {
  const after = stage ? nextAfter(board, stage) : undefined;
  const hires = after?.kind === "placement";
  if (stage && !after) return null;
  if (hires) return <p className="flex gap-2.5 border-t border-border bg-brand-wash px-4 py-3 text-sm leading-normal text-muted-foreground"><Lock aria-hidden="true" className="mt-0.5 size-4 flex-none text-primary-text" /><span>Si {reader} aprueba, te avisamos. A «{after.name}» solo {many ? "los pasas" : "lo pasas"} tú.</span></p>;
  const plural = many ? "s" : "";
  return <label className="flex cursor-pointer items-center gap-3 border-t border-border bg-brand-wash px-4 py-3 text-sm leading-normal">
    <Zap aria-hidden="true" className={cn("size-4 flex-none", autoAdvance ? "text-primary-text" : "text-muted-foreground")} />
    <span className="min-w-0 flex-1"><span className="block font-medium text-foreground">Avanza{plural && "n"} solo{plural} cuando {reader} apruebe</span>
      <span className="block text-muted-foreground">{!autoAdvance ? `Tú decides cuándo mover${many ? "los" : "lo"}.` : <>Pasa{plural && "n"} a {after ? <strong className="font-semibold text-foreground">{after.name}</strong> : "la siguiente etapa"}. Puedes deshacerlo.</>}</span></span>
    <Switch checked={autoAdvance} onCheckedChange={onToggle} />
  </label>;
}

/** How far ahead an answer may be asked for. */
const FARTHEST = 60;
const daysAhead = (days: number) => { const day = new Date(); return new Date(day.getFullYear(), day.getMonth(), day.getDate() + days); };

function DueChips({ labelledBy, draft, set }: { labelledBy: string; draft: Draft; set: (next: Partial<Draft>) => void }) {
  const chip = useRef<HTMLButtonElement>(null);
  const [choosing, setChoosing] = useState(false);
  const chosen = draft.customDate ? dueDate("custom", undefined, draft.customDate) ?? undefined : undefined;
  return <><ToggleGroup aria-labelledby={labelledBy} variant="outline" value={[draft.due]} className="flex-wrap"
      onValueChange={value => { if (value[0] === "custom") setChoosing(true); else if (value[0]) set({ due: value[0] as Draft["due"] }); }}>
      {(["soon", "week", "custom", "none"] as const).map(due => <ToggleGroupItem key={due} value={due} ref={due === "custom" ? chip : undefined} aria-haspopup={due === "custom" ? "dialog" : undefined}
        // Pressed already, the group has nothing to say: this one still opens its calendar.
        onClick={due === "custom" && draft.due === "custom" ? () => setChoosing(true) : undefined}
        className="h-10 rounded-xl px-3.5 aria-pressed:border-brand-selected-edge aria-pressed:bg-brand-selected aria-pressed:text-brand-selected-foreground">
        {draft.due === due ? <Check aria-hidden="true" /> : due === "custom" && <CalendarDays aria-hidden="true" />}{due === "custom" && draft.due !== "custom" ? "Elegir fecha" : dueLabel(due, draft.customDate)}
        {/* With a day chosen, by hand or by the template, it still says that it can be another. */}
        {due === "custom" && draft.due === "custom" && <><CalendarDays aria-hidden="true" /><span className="sr-only">, elegir otra fecha</span></>}</ToggleGroupItem>)}
    </ToggleGroup>
    <Popover open={choosing} onOpenChange={setChoosing}><PopoverContent anchor={chip} align="start" finalFocus={chip} aria-label="Elegir fecha" className="w-auto p-2">
      <Calendar mode="single" className="[--cell-size:--spacing(10)]" captionLayout="dropdown" startMonth={daysAhead(1)} endMonth={daysAhead(FARTHEST)} locale={es} autoFocus selected={draft.due === "custom" ? chosen : undefined} defaultMonth={chosen ?? daysAhead(1)} disabled={[{ before: daysAhead(1) }, { after: daysAhead(FARTHEST) }]}
        onSelect={day => { if (day) set({ due: "custom", customDate: today(day) }); setChoosing(false); }} />
    </PopoverContent></Popover></>;
}

function dueLabel(due: Draft["due"], custom: string | null): string {
  const day = dueDate(due, undefined, custom);
  if (!day) return "Sin fecha";
  const text = longDay(day.toISOString(), Intl.DateTimeFormat().resolvedOptions().timeZone);
  return text.charAt(0).toLocaleUpperCase("es-MX") + text.slice(1);
}

function consentText(items: Participation[], client: string, salary: boolean): string {
  const one = items.length === 1 ? givenName(items[0].candidate.full_name) : null;
  if (salary) return one ? `${one} me dio permiso por escrito de compartir sus datos con ${client}, incluido el sueldo que espera` : `Los ${items.length} candidatos me dieron permiso por escrito de compartir sus datos con ${client}, incluido el sueldo que esperan`;
  return one ? `${one} sabe que comparto sus datos con ${client}` : `Los ${items.length} candidatos saben que comparto sus datos con ${client}`;
}

function failureText(code: string): string {
  switch (code) {
    case "uncertain": return "No supimos si se envió. Reintenta sin miedo: si ya había llegado, no se manda dos veces.";
    case "unauthenticated": return "Tu sesión terminó. Inicia sesión en otra pestaña y vuelve a intentar.";
    case "submissions_disabled": return "Los envíos a clientes están apagados en tu empresa.";
    case "process_finished": return "El proceso de esta vacante ya terminó, así que no se puede enviar a nadie.";
    case "team_access_ended": return "Ya no formas parte del equipo de esta vacante.";
    case "validation_error": return "Algo de lo que escribiste no se aceptó. Revisa los contactos y las fechas.";
    default: return "No se envió a nadie. Vuelve a intentar.";
  }
}
