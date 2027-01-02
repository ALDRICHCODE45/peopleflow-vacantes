"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BellRing, Check, Zap, type LucideIcon } from "lucide-react";
import { ActionStatus } from "@/components/feedback/action-status";
import { SheetActions } from "@/components/feedback/sheet-actions";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { acceptRunAction, dismissRunAction, finishArrivalsAction } from "@/features/automations/actions";
import { HAPPENED, refusalText, type Trigger } from "@/features/automations/model";
import { when } from "@/features/client-portal/dates";
import { givenName } from "@/features/client-portal/model";
import { reach } from "@/features/clients/reach";
import type { Result } from "@/features/clients/model";
import { LockDialog } from "@/features/process-locks/lock-dialog";
import { lockSchema, type Lock } from "@/features/process-locks/model";
import type { InboxItem } from "../model";
import type { Settle } from "./interview-matter";

/** Where the sheet shows what a rule was waiting for. How an interview went is only what somebody said of it. */
const PROOF: Partial<Record<Trigger, { tab: string; label: string }>> = {
  answers_wanted: { tab: "answers", label: "Ver sus respuestas" }, checklist_done: { tab: "checklist", label: "Ver su checklist" }, test_finished: { tab: "psychometrics", label: "Ver su resultado" },
};
/** Nothing is left to answer: it is over for this person too. */
const OVER = ["automation_already_solved", "not_found"];

type Shared = { item: InboxItem; /** The foot of the panel. */ bar: HTMLElement | null; solved: boolean; locked: boolean; onSettled: Settle; /** The board is not what it was. */ onChanged: () => void };

function Said({ icon: Icon, title, children, action }: { icon: LucideIcon; title: string; children: ReactNode; action?: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl bg-brand-selected p-4">
    <div className="flex min-w-0 flex-1 basis-56 gap-3"><Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary-text" />
      <div className="min-w-0"><p className="text-[15px] font-semibold text-pretty break-words">{title}</p><p className="mt-0.5 text-sm text-pretty text-muted-foreground">{children}</p></div></div>{action}</div>;
}

/** One request at a time, whatever is pressed; what was already answered elsewhere is over here too. */
function useAnswer(item: InboxItem, onSettled: Settle, onChanged: () => void) {
  const [busy, setBusy] = useState<string | null>(null), [error, setError] = useState<string | null>(null), running = useRef(false), here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  useEffect(() => { setError(null); }, [item.id]);
  async function answer(what: string, action: () => Promise<Result<null>>, said: string, /** They lack something: it is asked there and not here. */ onLock?: (lock: Lock) => void) {
    if (running.current) return;
    running.current = true; setBusy(what); setError(null);
    const result = await reach(action());
    running.current = false;
    if (!here.current) return;
    setBusy(null);
    const lock = !result.ok && result.code === "stage_needs_pending" && onLock ? lockSchema.safeParse(result.data) : null;
    if (lock?.success) return onLock!(lock.data);
    if (!result.ok && !OVER.includes(result.code)) return setError(refusalText(result.code));
    onSettled(result.ok ? said : refusalText(result.code));
    onChanged();
  }
  return { busy, error, answer };
}
const status = (error: string | null) => error ? <ActionStatus id="rule-matter-error" tone="error" text={error} /> : undefined;
const sentence = (text: string) => text.charAt(0).toLocaleUpperCase("es-MX") + text.slice(1);
const spin = (on: boolean) => on && <Spinner aria-hidden="true" data-icon="inline-start" />;

/** What a rule proposes: the reason, where to check it, and yes or no. */
export function ProposalMatter({ item, proposal, bar, solved, locked, onSettled, onChanged, onProof }: Shared & { proposal: NonNullable<InboxItem["proposal"]>; onProof: (tab: string) => void }) {
  const { busy, error, answer } = useAnswer(item, onSettled, onChanged), proof = PROOF[proposal.trigger], name = givenName(item.candidates[0].full_name), here = item.stage?.name ?? "su columna";
  const off = locked || busy !== null, [lock, setLock] = useState<Lock | null>(null), full = item.candidates[0].full_name;
  useEffect(() => { setLock(null); }, [item.id]);
  const accept = (why?: string) => void answer("move", () => acceptRunAction(item.vacancy.id, proposal.run_id, why), `${name} ya está en «${proposal.next_stage.name}»`, setLock);
  const see = (tab: string) => () => { setLock(null); onProof(tab); };
  return <>
    {lock && !solved && <LockDialog name={full} stage={lock.stage_name} target={proposal.next_stage.name} needs={lock.needs} canSkip={lock.can_skip} pending={busy !== null} error={error ?? undefined} onClose={() => setLock(null)} onSkip={accept}
      help={{ interview_done: { action: { label: "Ver su ficha", onClick: see("summary") } }, checklist_done: { action: { label: "Revisarla", onClick: see("checklist") } }, checklist_answered: { action: { label: "Revisarla", onClick: see("checklist") } }, team_approved: { action: { label: "Ver", onClick: see("summary") } }, client_approved: { action: { label: "Ver", onClick: see("client") } }, test_finished: { action: { label: "Ver la prueba", onClick: see("psychometrics") } } }} />}
    <Said icon={Zap} title={HAPPENED[proposal.trigger]} action={proof && <Button type="button" variant="outline" className="h-10 bg-card max-sm:h-11 max-sm:w-full" onClick={() => onProof(proof.tab)}>{proof.label}</Button>}>{sentence(when(item.at, Intl.DateTimeFormat().resolvedOptions().timeZone))}</Said>
    {bar && !solved && !item.done && createPortal(<SheetActions status={status(error)}>
      <Button type="button" variant="outline" className="h-10" disabled={off} aria-busy={busy === "stay"} onClick={() => void answer("stay", () => dismissRunAction(item.vacancy.id, proposal.run_id), `${name} se queda en «${here}». No te lo vuelve a preguntar`)}>{spin(busy === "stay")}Dejar aquí</Button>
      <Button type="button" className="h-10" disabled={off} aria-busy={busy === "move"} onClick={() => accept()}>{spin(busy === "move")}Sí, pasar</Button>
    </SheetActions>, bar)}
  </>;
}

/** Who came into a column that tells whoever asks, and what they have to do. */
export function ArrivalMatter({ item, bar, solved, locked, onSettled, onChanged, move }: Shared & { /** Moving the only one there is. */ move: ReactNode }) {
  const { busy, error, answer } = useAnswer(item, onSettled, onChanged);
  return <>
    <Said icon={BellRing} title={item.text ?? "Revisa quién llegó"}>Así lo pide «{item.stage?.name}» cada vez que llega alguien.</Said>
    {bar && !solved && !item.done && createPortal(<SheetActions status={status(error)}>
      {move}
      <Button type="button" className="h-10" disabled={locked || busy !== null} aria-busy={busy === "done"} onClick={() => void answer("done", () => finishArrivalsAction(item.vacancy.id, item.candidates.map(candidate => candidate.participation_id)), "Quedó hecho")}>{spin(busy === "done") || <Check aria-hidden="true" data-icon="inline-start" />}Hecho</Button>
    </SheetActions>, bar)}
  </>;
}
