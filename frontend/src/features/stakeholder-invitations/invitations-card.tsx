"use client";

import * as React from "react";
import { cn } from "cn";
import { Ban, Eye, Link2, MailX, TriangleAlert } from "lucide-react";
import { ActionStatus, ActionStatusSlot } from "@/components/feedback/action-status";
import { ConfirmActionDialog } from "@/components/feedback/confirm-action-dialog";
import { notifyActionResult } from "@/components/feedback/notify";
import { SectionEmpty } from "@/components/feedback/state-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createStakeholderInvitationAction, listStakeholderInvitationsAction, revokeStakeholderInvitationAction } from "./actions";
import { CreateInvitationDialog } from "./create-invitation-dialog";
import { formatDay, formatInstant, formatRemaining } from "./format";
import { InviteLinkDialog } from "./invite-link-dialog";
import { MAX_PENDING_INVITATIONS, creatorName, invitationRole, invitationUrl, roleLabel, type CreatedInvitation, type InvitationRole, type InvitationFailure, type ListInvitationsResult, type PendingInvitation } from "./model";
import { together } from "@/lib/reads/together";

type Member = { user: { id: string; full_name: string } | null };
type Props = { members: readonly Member[]; stakeholderCount: number };
type Status = { tone: "success" | "error"; text: string } | null;

const UNCERTAIN: InvitationFailure["reason"][] = ["server_error", "no_response", "unrecognized_response"];
const createFailure = (failure: InvitationFailure) => failure.reason === "limit_reached"
  ? "Llegaste al máximo de 20 invitaciones pendientes. Revoca alguna para crear otra."
  : failure.reason === "forbidden" ? "Solo la persona dueña de la cuenta puede crear invitaciones."
    : failure.reason === "unauthenticated" ? "Tu sesión expiró. Inicia sesión para crear la invitación."
      : "No pudimos confirmar si se creó el enlace. Si aparece una invitación nueva en la lista, revócala y crea otra.";
const revokeFailure = (failure: InvitationFailure) => failure.reason === "forbidden"
  ? "Solo la persona dueña de la cuenta puede revocar invitaciones. El enlace sigue activo."
  : failure.reason === "unauthenticated" ? "Tu sesión expiró. Inicia sesión para revocar la invitación."
    : "No pudimos confirmar la revocación. Revisa la lista: si la invitación sigue ahí, vuelve a revocarla.";

/** «de reclutador» / «de stakeholder»: names the role in the revoke label and confirmation. */
const roleNoun = (role: InvitationRole) => roleLabel(role).toLowerCase();

/**
 * Owner-only «Invitar por enlace» card under Equipo (artboard 04): create a copyable single-use link for a recruiter
 * or a stakeholder (S6), list pending invitations by creation date (the API never returns a token again) and revoke
 * them. Removing a member stays in the members list «Acciones».
 */
export function StakeholderInvitationsCard({ members, stakeholderCount }: Props) {
  const [list, setList] = React.useState<ListInvitationsResult | null>(null);
  const [creating, setCreating] = React.useState(false);
  const [noteRejected, setNoteRejected] = React.useState(0);
  const [created, setCreated] = React.useState<CreatedInvitation | null>(null);
  const [fresh, setFresh] = React.useState<string | null>(null);
  const [revoking, setRevoking] = React.useState<PendingInvitation | null>(null);
  const [pending, setPending] = React.useState<"create" | "revoke" | null>(null);
  const [status, setStatus] = React.useState<Status>(null);
  const lock = React.useRef(false);
  const sequence = React.useRef(0);
  const active = React.useRef(true);
  const statusId = React.useId();
  const limitId = React.useId();

  const refresh = React.useCallback(async () => {
    const request = ++sequence.current;
    const result = await together(listStakeholderInvitationsAction).catch((): ListInvitationsResult => ({ ok: false, reason: "no_response", reference: {} }));
    if (active.current && sequence.current === request) setList(result);
  }, []);
  React.useEffect(() => {
    active.current = true;
    const reads = sequence;
    void refresh();
    // Unmounting invalidates any read still in flight.
    return () => { active.current = false; reads.current++; };
  }, [refresh]);

  async function create({ role, note }: { role: InvitationRole; note: string | undefined }) {
    if (lock.current) return;
    lock.current = true; setPending("create"); setStatus(null);
    const result = await createStakeholderInvitationAction(note === undefined ? { role } : { role, note }).catch((): InvitationFailure => ({ ok: false, reason: "no_response", reference: {} }));
    if (!active.current) return;
    if (!result.ok && result.reason === "invalid_note") {
      // The owner can fix the note in the open dialog: nothing was created, so there is nothing to re-read.
      setNoteRejected(count => count + 1);
      lock.current = false; setPending(null);
      return;
    }
    setCreating(false);
    if (result.ok) {
      setCreated(result.invitation);
      setFresh(result.invitation.id);
      notifyActionResult({ key: "stakeholder-invitation", type: "success", title: "Enlace de invitación creado", description: "Cópialo ahora: no se vuelve a mostrar." });
    } else {
      const text = createFailure(result);
      setStatus({ tone: "error", text });
      notifyActionResult({ key: "stakeholder-invitation", type: "error", title: "No se creó el enlace", description: text, reference: { ...result.reference, at: new Date().toISOString() } });
    }
    // Success, the limit and an uncertain outcome all change what is pending: read it once, never retry the write.
    await refresh();
    lock.current = false; if (active.current) setPending(null);
  }

  async function revoke() {
    if (!revoking || lock.current) return;
    lock.current = true; setPending("revoke"); setStatus(null);
    const result = await revokeStakeholderInvitationAction(revoking.id).catch((): InvitationFailure => ({ ok: false, reason: "no_response", reference: {} }));
    if (!active.current) return;
    if (result.ok) {
      setStatus({ tone: "success", text: "Invitación revocada" });
      notifyActionResult({ key: "stakeholder-invitation", type: "success", title: "Invitación revocada", description: "El enlace ya no funciona." });
    } else {
      setStatus({ tone: "error", text: "No se revocó la invitación" });
      notifyActionResult({ key: "stakeholder-invitation", type: "error", title: "No se revocó la invitación", description: revokeFailure(result), reference: { ...result.reference, at: new Date().toISOString() } });
    }
    setRevoking(null);
    if (result.ok || UNCERTAIN.includes(result.reason)) await refresh();
    lock.current = false; if (active.current) setPending(null);
  }

  const items = list?.ok ? list.items : [];
  const atLimit = items.length >= MAX_PENDING_INVITATIONS;
  const empty = list?.ok === true && items.length === 0 && stakeholderCount === 0;
  const createButton = (attributes: { describedBy?: string; className?: string } = {}) => <Button type="button" className={cn("min-h-10", attributes.className)} disabled={pending !== null || atLimit}
    aria-describedby={[attributes.describedBy, status ? statusId : undefined].filter(Boolean).join(" ") || undefined} onClick={() => { setStatus(null); setNoteRejected(0); setCreating(true); }}>
    <Link2 data-icon="inline-start" aria-hidden="true" />Crear enlace de invitación
  </Button>;

  return <Card data-pf-stakeholder-invitations="">
    <CardHeader className="border-b max-sm:grid-cols-1">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Eye className="size-5" /></span>
        <div className="flex min-w-0 flex-col gap-1">
          <CardTitle><h2>Invitar por enlace</h2></CardTitle>
          <CardDescription>Invita a reclutadores, que trabajan las vacantes que les asignes, o a stakeholders, que ven Métricas y los documentos de las vacantes en solo lectura.</CardDescription>
        </div>
      </div>
      {/* On phones the action stacks under the title at full width instead of squeezing the description. */}
      {list?.ok && !empty && <CardAction className="max-sm:col-start-1 max-sm:row-span-1 max-sm:row-start-auto max-sm:justify-self-stretch">{createButton({ describedBy: atLimit ? limitId : undefined, className: "max-sm:w-full" })}</CardAction>}
    </CardHeader>
    <CardContent className="flex flex-col gap-3">
      {list === null ? <div aria-busy="true" className="flex flex-col gap-3"><span role="status" className="sr-only">Cargando invitaciones</span>
        {[0, 1].map(key => <Skeleton key={key} aria-hidden="true" className="h-10 w-full" />)}</div>
        : !list.ok ? <div className="flex flex-wrap items-center gap-3">
          <ActionStatus id={`${statusId}-read`} tone="error" text="No pudimos cargar las invitaciones. Es seguro reintentar." />
          <Button type="button" variant="outline" className="min-h-10" onClick={() => { setList(null); void refresh(); }}>Reintentar</Button>
        </div>
          : empty ? <SectionEmpty icon={Eye} tone="info" title="Aún no invitas a nadie"
            description="Crea un enlace para un reclutador o un stakeholder y envíaselo." />
            : <>
              {atLimit && <p id={limitId} className="flex gap-2 text-sm"><TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-status-review" /><span>Tienes 20 invitaciones pendientes, el máximo. Revoca alguna que ya no uses para crear otra.</span></p>}
              {items.length === 0 ? <SectionEmpty icon={MailX} tone="empty" title="No hay invitaciones pendientes"
                description="Los enlaces que crees aparecen aquí hasta que alguien los use, venzan o los revoques." />
                : <Table aria-labelledby={`${statusId}-title`}>
                  <TableCaption className="mt-0 mb-2 text-left text-foreground caption-top">
                    <span id={`${statusId}-title`} className="font-semibold">Invitaciones pendientes</span> <span className="text-muted-foreground tabular-nums">{items.length} de {MAX_PENDING_INVITATIONS}</span>
                  </TableCaption>
                  <TableHeader><TableRow><TableHead>Invitación</TableHead><TableHead>Rol</TableHead><TableHead>Creada por</TableHead><TableHead>Vence</TableHead><TableHead><span className="sr-only">Acciones</span></TableHead></TableRow></TableHeader>
                  <TableBody className="tabular-nums">{items.map(item => <TableRow key={item.id}>
                    <TableCell>
                      <span className="flex flex-wrap items-center gap-2">{item.note ? <span className="font-medium break-words">{item.note}</span> : formatInstant(item.created_at)}{item.id === fresh && <Badge variant="accent">Nueva</Badge>}</span>
                      {item.note && <span className="block text-xs text-muted-foreground">{formatInstant(item.created_at)}</span>}
                    </TableCell>
                    <TableCell><Badge variant={invitationRole(item) === "recruiter" ? "info" : "neutral"}>{roleLabel(invitationRole(item))}</Badge></TableCell>
                    <TableCell>{creatorName(item.created_by, members)}</TableCell>
                    <TableCell><span className="block">{formatDay(item.expires_at)}</span><span className="block text-xs text-muted-foreground">{formatRemaining(item.expires_at)}</span></TableCell>
                    <TableCell className="text-right"><Button type="button" variant="ghost" className="min-h-10" disabled={pending !== null}
                      aria-label={`Revocar invitación de ${roleNoun(invitationRole(item))} del ${formatInstant(item.created_at)}`} onClick={() => setRevoking(item)}><Ban data-icon="inline-start" aria-hidden="true" />Revocar</Button></TableCell>
                  </TableRow>)}</TableBody>
                </Table>}
            </>}
      {empty && <div className="flex justify-center">{createButton({ className: "max-sm:w-full" })}</div>}
      <ActionStatusSlot>{status && <ActionStatus id={statusId} tone={status.tone} text={status.text} />}</ActionStatusSlot>
    </CardContent>
    {list?.ok && !empty && <CardFooter className="border-t">
      <p className="text-xs text-muted-foreground">Por seguridad el enlace no se vuelve a mostrar. Si se perdió, revoca la invitación y crea otra. Quitar a alguien se hace desde «Acciones» en la lista de miembros.</p>
    </CardFooter>}
    {creating && <CreateInvitationDialog pending={pending === "create"} noteRejections={noteRejected} onSubmit={input => void create(input)} onClose={() => setCreating(false)} />}
    {created && <InviteLinkDialog url={invitationUrl(window.location.origin, created.url_token)} expiresAt={created.expires_at} role={invitationRole(created)} onClose={() => setCreated(null)} />}
    <ConfirmActionDialog open={revoking !== null} onOpenChange={open => { if (!open && pending !== "revoke") setRevoking(null); }} onConfirm={() => void revoke()}
      icon={Ban} tone="destructive" title={revoking ? `¿Revocar la invitación de ${roleNoun(invitationRole(revoking))} del ${formatInstant(revoking.created_at)}?` : "¿Revocar la invitación?"}
      description="El enlace deja de funcionar de inmediato. Si la persona todavía no se une, tendrás que enviarle uno nuevo."
      confirmLabel="Revocar invitación" pendingLabel="Revocando…" pending={pending === "revoke"} />
  </Card>;
}
