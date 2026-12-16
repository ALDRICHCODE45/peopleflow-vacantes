"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CirclePause, EllipsisIcon, LayoutDashboard, PencilIcon, Play } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useVacancyOwnership } from "@/features/employer-vacancies/lifecycle-ownership";
import { vacancyEditorHref, vacancyPipelineHref } from "@/features/employer-vacancies/model";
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

/**
 * Owner verbs in the detail's title row (design 03 «e1»): «Editar vacante» + «⋯» (Pausar/Reanudar publicación when the backend
 * allows them, «Abrir en mi panel»). Links and the panel's own lifecycle dialog only, never private data. While a recruiter's
 * permission read is in flight the same element holds the pair's footprint, so nothing moves when it lands.
 */
export function PublicOwnerActions({ jobId, title, className }: { jobId: string; title: string; className?: string }) {
  const ownership = useVacancyOwnership(jobId, "vacancy");
  const [selected, setSelected] = useState<PublicVerb | null>(null);
  if (ownership.status !== "pending" && ownership.status !== "owner") return null;
  const slot = cn("flex items-center gap-2", className);
  if (ownership.status === "pending") return <div data-owner-actions="" aria-busy="true" className={slot}>
    <Skeleton aria-hidden="true" className="h-10 w-40 rounded-2xl max-sm:flex-1" />
    <Skeleton aria-hidden="true" className="size-10 shrink-0 rounded-2xl" />
  </div>;
  const { snapshot, refresh, update } = ownership;
  const verbs = snapshot.data.allowed_actions.filter((action): action is PublicVerb => action in PUBLIC_VERBS);
  return <div data-owner-actions="" className={slot}>
    <Link href={vacancyEditorHref(jobId)} aria-label={`Editar vacante ${title}`} className={buttonVariants({ variant: "outline", className: "min-h-10 max-sm:min-h-11 max-sm:flex-1" })}>
      <PencilIcon aria-hidden="true" data-icon="inline-start" />Editar vacante
    </Link>
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button type="button" variant="outline" size="icon" aria-label={`Más acciones para ${title}`} className="size-10 shrink-0 max-sm:size-11" />}>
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
          <DropdownMenuItem className="min-h-10 whitespace-nowrap" render={<Link href={vacancyPipelineHref(jobId)} />}><LayoutDashboard aria-hidden="true" />Abrir en mi panel</DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
    {selected && <LifecycleActionDialog draftId={jobId} title={title} action={selected} snapshot={snapshot} open
      onOpenChange={open => { if (!open) setSelected(null); }} onChanged={update} />}
  </div>;
}
