"use client";
import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { Check, LockKeyhole } from "lucide-react";
import { ActionStatus } from "@/components/feedback/action-status";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogMedia, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { givenName } from "@/features/client-portal/model";
import { lacking, toSay, MAX_REASON, wordsOf, type Need, type NeedKind } from "./model";

/** What is known here of something that is missing, and what solves it without leaving. */
export type Help = Partial<Record<NeedKind, { detail?: string; action?: { label: string; onClick: () => void; busy?: boolean } }>>;

/** A button with the name of a column, that can be long: in two lines, and never out of the window. */
const NAMED = "h-auto min-h-10 min-w-0 shrink py-2 leading-tight text-balance whitespace-normal wrap-anywhere max-sm:min-h-11";

/**
 * Somebody cannot leave their column yet (`design/configurable-processes/04-un-candado.html`): what they lack, what solves it, and, for
 * whoever answers for the vacancy, going on anyway by saying why. Staying is the main answer.
 */
export function LockDialog({ name, stage, target, needs, canSkip, pending, error, help = {}, finalFocus, onSkip, onClose, children }: {
  name: string; /** The column that asks. */ stage: string; /** Where they were going. */ target: string; needs: readonly Need[]; canSkip: boolean; pending: boolean; error?: string;
  help?: Help; finalFocus?: ComponentProps<typeof AlertDialogContent>["finalFocus"]; onSkip: (reason: string) => void; onClose: () => void; /** What else is written when they move. */ children?: ReactNode;
}) {
  const [why, setWhy] = useState<string | null>(null), id = useId(), lacks = lacking(needs).length, who = givenName(name);
  const status = error && <ActionStatus id={`${id}-error`} tone="error" text={error} />;
  return <AlertDialog open onOpenChange={open => { if (!open && !pending) onClose(); }}>
    <AlertDialogContent finalFocus={finalFocus} className="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto]">
      <AlertDialogHeader>
        <AlertDialogMedia className="bg-status-review/12 text-status-review"><LockKeyhole aria-hidden="true" /></AlertDialogMedia>
        <AlertDialogTitle>{why === null ? `A ${name} le falta${lacks === 1 ? " 1 cosa" : `n ${lacks} cosas`} para pasar` : `¿Pasar a ${name} de todos modos?`}</AlertDialogTitle>
        <AlertDialogDescription>{why === null ? `Lo pide la columna «${stage}».` : `Se va a «${target}» sin lo que pide «${stage}».`}</AlertDialogDescription>
      </AlertDialogHeader>
      <div className="-mx-1 flex min-h-0 min-w-0 flex-col gap-4 overflow-y-auto overscroll-contain px-1 [scrollbar-width:thin]">
        {why === null ? <>
          <ul className="flex flex-col divide-y divide-border rounded-2xl ring-1 ring-border ring-inset">{toSay(needs).map(({ kind, met }) => {
            const words = wordsOf(kind), { detail, action } = help[kind as NeedKind] ?? {};
            return <li key={kind} className="flex min-h-15 flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
              {met ? <Check aria-hidden="true" strokeWidth={2.4} className="size-4.5 shrink-0 text-status-success" /> : <LockKeyhole aria-hidden="true" className="size-4.5 shrink-0 text-status-review" />}
              <div className="min-w-0 flex-1 basis-40"><p className="text-[15px] leading-snug font-medium">{words.title}</p><p className="text-sm leading-snug text-pretty break-words text-muted-foreground">{met ? words.met : detail ?? words.missing}</p></div>
              {!met && action && <Button type="button" variant="outline" className="h-10 max-sm:h-11 max-sm:w-full" disabled={pending || action.busy} aria-busy={action.busy} onClick={action.onClick}>{action.busy && <Spinner aria-hidden="true" data-icon="inline-start" />}{action.label}</Button>}
            </li>;
          })}</ul>
          {!canSkip && <p className="text-sm text-pretty text-muted-foreground">Si tiene que pasar así, pídeselo a quien lleva la vacante.</p>}
        </> : <>
          <Field><FieldLabel htmlFor={id}>Por qué {who} pasa así</FieldLabel>
            <Textarea id={id} rows={3} autoFocus maxLength={MAX_REASON} value={why} disabled={pending} aria-describedby={`${id}-help`} onChange={event => setWhy(event.target.value)} className="min-h-20 text-base lg:text-sm" />
            <FieldDescription id={`${id}-help`}>Queda en su historial, con tu nombre.</FieldDescription></Field>
          {children}
        </>}
        {status}
      </div>
      <AlertDialogFooter>
        {why === null ? <>
          {canSkip && <Button type="button" variant="outline" className="min-h-10 shrink-0" disabled={pending} onClick={() => setWhy("")}>Pasar de todos modos</Button>}
          <AlertDialogCancel autoFocus variant="default" className={NAMED} disabled={pending}>Dejar en «{stage}»</AlertDialogCancel>
        </> : <>
          <Button type="button" variant="outline" className="min-h-10 shrink-0" disabled={pending} onClick={() => setWhy(null)}>Volver</Button>
          <AlertDialogAction className={NAMED} disabled={pending || !why.trim()} aria-busy={pending || undefined} onClick={() => onSkip(why.trim())}>{pending && <Spinner aria-hidden="true" data-icon="inline-start" />}{pending ? "Pasando…" : `Pasar a «${target}»`}</AlertDialogAction>
        </>}
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}
