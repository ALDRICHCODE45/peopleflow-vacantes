"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CirclePause, EllipsisIcon, LayoutDashboard, PencilIcon, Play } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useSessionHint } from "@/features/identity/session-hint";
import { useVacancyOwnership } from "@/features/employer-vacancies/lifecycle-ownership";
import { vacancyEditorHref } from "@/features/employer-vacancies/model";
import { LifecycleActionDialog } from "@/features/vacancy-lifecycle/ui/lifecycle-action-dialog";

/** Only these two lifecycle verbs live on the public page (S2); the rest stay in the panel. No «Duplicar»: it does not exist (L5). */
const PUBLIC_VERBS = { pause: { label: "Pausar publicación", Icon: CirclePause }, resume: { label: "Reanudar publicación", Icon: Play } } as const;
type PublicVerb = keyof typeof PUBLIC_VERBS;

/** Mounted only while the menu is open: each opening reads the current allowed_actions (no local transition table). */
function RefreshOnOpen({ refresh }: { refresh: () => void }) {
  const onOpen = useRef(refresh);
  useEffect(() => { onOpen.current(); }, []);
  return null;
}

/** «Abrir en mi panel» opens the vacancy's configuration (L11), the panel's own «Configuración» tab (vacancy-frame.tsx), whose
    index lands on its first page. */
const vacancyConfigurationHref = (jobId: string) => `/empresa/vacantes/${jobId}/configuracion`;

// The final pair's size classes, shared by the reserved and pending twins so the footprint is the same element for element.
const EDIT_SIZE = "min-h-10 max-sm:min-h-11 max-sm:flex-1";
const MORE_SIZE = "size-10 shrink-0 max-sm:size-11";

/** While React hydrates the cached, one-for-everyone HTML (S7), the reserved slot hides itself before the first paint when
    the pre-paint script (session-cookie.ts) marked <html> as a visitor's or a known candidate's: they never see it reflow. */
const HIDDEN_UNTIL_HINT = "[html[data-pf-role-hint=none]_&]:hidden [html[data-pf-role-hint=candidate]_&]:hidden";

/** The pair's footprint without the pair: a pulse while a recruiter's read runs, invisible when only space is kept. A plain
    render helper (not a component), so React keeps the same slot element from reserved to pending to the real pair. */
function ownerSlotTwin(busy: boolean, className: string, hintPending = false) {
  const tone = busy ? "border-transparent bg-muted text-transparent [&_svg]:invisible" : "invisible";
  return <div data-owner-actions={busy ? "pending" : "reserved"} data-role-hint-pending={hintPending ? "" : undefined} aria-busy={busy || undefined} aria-hidden={busy ? undefined : true} className={cn(className, hintPending && HIDDEN_UNTIL_HINT)}>
    <Skeleton aria-hidden="true" className={cn(buttonVariants({ variant: "outline" }), EDIT_SIZE, tone)}><PencilIcon aria-hidden="true" data-icon="inline-start" />Editar vacante</Skeleton>
    <Skeleton aria-hidden="true" className={cn(MORE_SIZE, "rounded-2xl", !busy && "invisible")} />
  </div>;
}

/**
 * Owner verbs in the detail's title row (design 03 «e1»): «Editar vacante» + «⋯» (Pausar/Reanudar publicación when the backend
 * allows them, «Abrir en mi panel» → the vacancy's configuration). Links and the panel's own lifecycle dialog only, never
 * private data.
 *
 * No layout shift (S2, L11): the slot exists whenever the viewer may still be or is a recruiter: while the session resolves
 * (unless the browser's layout-only role hint says visitor or candidate; before hydration CSS reads the pre-paint copy of
 * that hint, S7), during a recruiter's permission read (a pulse with the pair's exact footprint) and, empty, for a recruiter
 * the backend did not authorise, from `sm` up only: phones drop that empty band (L11 «Hueco 390: Achicarlo en celular»), accepting one collapse
 * when the answer lands so the own vacancy's pair still lands in place. Visitors, candidates and accounts without a role keep
 * the full title width. The hint never authorises anything: the verbs still need `/v2/me` recruiter + lifecycle 200.
 */
export function PublicOwnerActions({ jobId, title, className }: { jobId: string; title: string; className?: string }) {
  const ownership = useVacancyOwnership(jobId, "vacancy");
  const hint = useSessionHint();
  const [selected, setSelected] = useState<PublicVerb | null>(null);
  const slot = cn("flex items-center gap-2", className);
  if (ownership.status === "pending") return ownerSlotTwin(true, slot);
  if (ownership.status === "unknown") return hint === "none" || hint === "candidate" ? null : ownerSlotTwin(false, slot, hint === "hydrating");
  if (ownership.status === "none") return ownership.recruiter ? ownerSlotTwin(false, cn(slot, "max-sm:hidden")) : null;
  const { snapshot, refresh, update } = ownership;
  const verbs = snapshot.data.allowed_actions.filter((action): action is PublicVerb => action in PUBLIC_VERBS);
  return <div data-owner-actions="" className={slot}>
    <Link href={vacancyEditorHref(jobId)} aria-label={`Editar vacante ${title}`} className={cn(buttonVariants({ variant: "outline", className: EDIT_SIZE }))}>
      <PencilIcon aria-hidden="true" data-icon="inline-start" />Editar vacante
    </Link>
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button type="button" variant="outline" size="icon" aria-label={`Más acciones para ${title}`} className={MORE_SIZE} />}>
        <EllipsisIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-auto min-w-56">
        <RefreshOnOpen refresh={refresh} />
        {verbs.length > 0 && <>
          <DropdownMenuGroup>
            {verbs.map(verb => {
              const { label, Icon } = PUBLIC_VERBS[verb];
              return <DropdownMenuItem key={verb} className="min-h-10 whitespace-nowrap" onClick={() => setSelected(verb)}><Icon aria-hidden="true" />{label}</DropdownMenuItem>;
            })}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
        </>}
        <DropdownMenuGroup>
          <DropdownMenuItem className="min-h-10 whitespace-nowrap" render={<Link href={vacancyConfigurationHref(jobId)} />}><LayoutDashboard aria-hidden="true" />Abrir en mi panel</DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
    {selected && <LifecycleActionDialog draftId={jobId} title={title} action={selected} snapshot={snapshot} open
      onOpenChange={open => { if (!open) setSelected(null); }} onChanged={update} />}
  </div>;
}
