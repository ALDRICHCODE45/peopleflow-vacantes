"use client";

import Link from "next/link";
import { PencilIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useVacancyEditPermission } from "@/features/employer-vacancies/vacancy-permissions";
import { vacancyEditorHref } from "@/features/employer-vacancies/model";

// From 768 px the compact card (T6) puts both outlined actions on the card surface, not the page background.
const EDIT = cn(buttonVariants({ variant: "outline" }), "min-h-11 px-4 md:bg-card dark:md:bg-transparent");

/**
 * S3 (design 03 «Listado con una vacante de su empresa»): on a card the recruiter may manage, the bookmark's place holds an
 * outlined «Editar» to the panel editor, right before «Ver vacante». While the permission read runs, an invisible twin keeps
 * its footprint so «Editar» landing moves nothing; any other card renders nothing here.
 */
export function PublicCardOwnerEdit({ jobId, title }: { jobId: string; title: string }) {
  const permission = useVacancyEditPermission(jobId);
  if (permission === "none") return null;
  // A wrapper, not a bare <a>: the phone action bar stretches its direct links (only «Ver vacante» takes the row).
  return <div className="flex shrink-0">
    {permission === "pending"
      ? <span data-owner-edit-pending="" aria-hidden="true" className={cn(EDIT, "invisible")}><PencilIcon data-icon="inline-start" />Editar</span>
      : <Link href={vacancyEditorHref(jobId)} aria-label={`Editar vacante "${title}"`} className={EDIT}><PencilIcon aria-hidden="true" data-icon="inline-start" className="text-muted-foreground" />Editar</Link>}
  </div>;
}
