"use client";
import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useMutation, useMutationState, useQuery } from "@tanstack/react-query";
import { BookmarkIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ActionBar, ActionStatus, ActionStatusSlot } from "@/components/feedback/action-status";
import { dismissActionResult, notifyActionResult } from "@/components/feedback/notify";
import { useIdentity } from "@/features/identity/identity-session";
import type { Identity } from "@/features/identity/model";
import { candidateAuthHref } from "@/features/identity/return-to";
import { cn } from "@/lib/utils";
import { loadSavedJobIdsAction, removeSavedJobAction, saveJobAction } from "./actions";
import { savedJobErrorCopy } from "./feedback";
import { savedJobIdsKey, savedJobsQueryClient, updateSavedJobIds } from "./queries";
import { type SavedJobsFailure } from "./model";
import { SavedJobReturnIntent } from "./return-intent";
import { navigateSavedJob } from "./navigate";
import { VisitorSavePrompt } from "./visitor/save-prompt";
import { together } from "@/lib/reads/together";

type Props = { jobId: string; title: string; placement?: "card" | "detail" | "bar"; children?: ReactNode;
  /** Optional host override for the visitor prompt. */
  onVisitorSaveT3?: (jobId: string, returnTo: string) => void;
  /** Card only: a recruiter's owner shortcut (S3 «Editar»), placed before the link in the bookmark's action bar. */
  ownerAction?: ReactNode };
// The card's bookmark: 40 px from 768 up, 44 px on phones (S11: every target on the phone board ≥ 44 px).
function size(placement: Props["placement"]) { return placement === "detail" || placement === "bar" ? "size-12 shrink-0" : "size-10 max-md:size-11"; }

function outlined(placement: Props["placement"]) { return placement === "detail" || placement === "bar"; }

/** Only this island resolves identity. Its children remain server-rendered public content. */
export function SavedJobControl(props: Props) {
  const identity = useIdentity();
  return <>{props.placement === "detail" && <SavedJobReturnIntent />}<ResolvedControl {...props} identityState={identity} /></>;
}

function ResolvedControl(props: Props & { identityState: ReturnType<typeof useIdentity> }) {
  const identity = props.identityState;
  if (identity.status === "loading") return <Layout {...props} control={<span aria-hidden="true" className={cn("block shrink-0", size(props.placement))} />} />;
  if (identity.result?.ok && identity.result.data.role === "recruiter")
    // Both nodes come from the server card (RSC): keyed, so React never reads them as an unkeyed list.
    return props.ownerAction && props.placement !== "detail"
      ? <ActionBar status={null}>{[<Fragment key="owner">{props.ownerAction}</Fragment>, <Fragment key="link">{props.children}</Fragment>]}</ActionBar>
      : props.children ?? null;
  if (identity.status === "ready" && identity.result?.ok && identity.result.data.role === "candidate")
    return <CandidateControl key={identity.result.data.user.id} {...props} identity={identity.result.data} />;
  return <VisitorControl {...props} />;
}

function Layout({ placement, children, control, status }: Props & { control: ReactNode; status?: ReactNode }) {
  // The phone's apply bar: bookmark first; results go to the toast, so the bar keeps its height.
  if (placement === "bar") return <div className="flex min-w-0 flex-col gap-1">
    {status}
    <div className="flex min-w-0 items-center gap-2.5"><div className="shrink-0 group-has-[[data-applied],[data-company-session]]/bar:hidden">{control}</div><div className="min-w-0 flex-1">{children}</div></div>
  </div>;
  // Direction 03 explicitly joins the detail actions and places the status below
  // this split pair. The listing uses the standard compact ActionBar (§12).
  if (placement === "detail") return <div className="flex min-w-0 flex-col">
    <div className="flex min-w-0 items-start [&>div>a]:rounded-r-none [&>button]:rounded-l-none">
      {children && <div className="min-w-0 flex-1">{children}</div>}{control}
    </div>
    <ActionStatusSlot>{status}</ActionStatusSlot>
  </div>;
  return <ActionBar status={status}>{children}{control}</ActionBar>;
}

function VisitorControl(props: Props) {
  const [returnTo, setReturnTo] = useState(`/vacantes/${props.jobId}`);
  const currentReturnTo = () => `${window.location.pathname}${window.location.search}`;
  const trigger = <Button type="button" variant={outlined(props.placement) ? "outline" : "ghost"} size="icon" className={size(props.placement)}
    aria-pressed={false} aria-label={`Guardar ${props.title}`} onClick={() => setReturnTo(currentReturnTo())}>
    <BookmarkIcon aria-hidden="true" />
  </Button>;
  return <Layout {...props} control={props.onVisitorSaveT3
    ? <Button type="button" variant={outlined(props.placement) ? "outline" : "ghost"} size="icon" className={size(props.placement)}
      aria-pressed={false} aria-label={`Guardar ${props.title}`} onClick={() => props.onVisitorSaveT3!(props.jobId, currentReturnTo())}><BookmarkIcon aria-hidden="true" /></Button>
    : <VisitorSavePrompt jobId={props.jobId} returnTo={returnTo} trigger={trigger} />} />;
}

type ResultLine = { tone: "success" | "error"; text: string; action?: { title: string; onClick: () => void } | "saved" };
export function CandidateControl(props: Props & { identity: Identity; returnIntent?: () => void }) {
  const { jobId, title, identity } = props;
  const statusId = useId();
  const client = savedJobsQueryClient(identity);
  const key = `saved-job:${jobId}`;
  const mutationKey = ["saved-jobs", "toggle", jobId];
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const [line, setLine] = useState<ResultLine>();
  const ids = useQuery({ queryKey: savedJobIdsKey, queryFn: async () => {
    const result = await together(loadSavedJobIdsAction);
    if (!result.ok) throw result;
    return result.data;
  } }, client);
  const confirmed = ids.data?.job_ids.includes(jobId) ?? false;
  const writes = useMutationState({ filters: { mutationKey, status: "pending" }, select: mutation => mutation.state.variables as boolean }, client);
  const pending = writes.length > 0;
  // S5: every bookmark of this vacancy shows the write on its way; if it fails, the confirmed state is back by itself.
  const saved = pending ? !writes.at(-1) : confirmed;
  const [pop, setPop] = useState(false);
  const mutation = useMutation({ mutationKey, mutationFn: async (remove: boolean) => {
    dismissActionResult(key); setLine(undefined);
    const result = await (remove ? removeSavedJobAction(jobId) : saveJobAction(jobId)).catch((): SavedJobsFailure => ({ ok: false, reason: "no_response", reference: {} }));
    props.returnIntent?.();
    if (!active.current) return;
    if (result.ok) {
      updateSavedJobIds(client, jobId, !remove);
      const title = remove ? "Quitaste la vacante" : "Vacante guardada";
      const description = remove ? "Ya no aparece en tus vacantes guardadas." : "La encontrarás en Vacantes guardadas.";
      const action = { title: "Deshacer", onClick: () => run(!remove) };
      setLine({ tone: "success", text: title, action: remove ? action : "saved" });
      notifyActionResult({ key, type: "success", title, description, action });
    } else {
      const copy = savedJobErrorCopy(result, remove);
      const action = result.reason === "unauthenticated" ? { title: "Iniciar sesión", onClick: () => navigateSavedJob(candidateAuthHref("login", `${window.location.pathname}${window.location.search}`)) }
        : copy.retry ? { title: "Reintentar", onClick: () => run(remove) } : undefined;
      setLine({ tone: "error", text: copy.title, action });
      notifyActionResult({ key, type: "error", title: copy.title, description: copy.description, action, reference: { ...result.reference, at: new Date().toISOString() } });
    }
  } }, client);
  function run(remove: boolean) {
    // One lock across every appearance of this vacancy; never queue double clicks.
    if (!active.current || client.isMutating({ mutationKey }) > 0) return;
    setPop(!remove);
    mutation.mutate(remove);
  }
  const started = useRef(false);
  useEffect(() => {
    if (!props.returnIntent || started.current) return;
    started.current = true;
    run(false);
  });
  const readError = ids.isError && !ids.data;
  const status = line ? <ActionStatus id={statusId} tone={line.tone} text={line.text} action={line.action === "saved"
    ? <Link href="/candidato/guardadas" className="inline-flex min-h-11 items-center underline underline-offset-4 sm:min-h-10">Ver guardadas</Link>
    : line.action && <Button type="button" variant="link" className="min-h-11 sm:min-h-10" disabled={pending} onClick={line.action.onClick}>{line.action.title}</Button>} />
    : readError ? <ActionStatus id={statusId} tone="error" text="No pudimos cargar tus guardadas" action={<Button type="button" variant="link" className="min-h-11 sm:min-h-10" disabled={ids.isFetching} onClick={() => void ids.refetch()}>Reintentar</Button>} /> : null;
  if (props.returnIntent) return <ActionStatusSlot>{pending
    ? <span className="inline-flex items-center gap-2" role="status"><Spinner aria-hidden="true" />Guardando vacante…</span> : status}</ActionStatusSlot>;
  return <Layout {...props} status={props.placement === "bar" && !readError ? null : status} control={<Button type="button" variant={outlined(props.placement) ? "outline" : "ghost"} size="icon"
    className={cn(size(props.placement), saved && "text-primary")} aria-label={saved ? `Quitar ${title} de guardadas` : `Guardar ${title}`}
    aria-pressed={saved} aria-busy={pending} aria-describedby={status && (props.placement !== "bar" || readError) ? statusId : undefined}
    disabled={!ids.data} onClick={() => run(saved)}>
    <BookmarkIcon aria-hidden="true" className={cn(saved && "fill-current", saved && pop && "motion-safe:animate-in motion-safe:zoom-in-75 motion-safe:duration-200")} />
  </Button>} />;
}
