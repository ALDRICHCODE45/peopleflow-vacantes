"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { reach } from "@/features/clients/reach";
import { useConfigLifecycle } from "@/features/employer-vacancies/vacancy-config/lifecycle";
import { loadVacancySettingsAction } from "@/features/process-templates/actions";
import { AnswererCard } from "./answerer-card";
import { together } from "@/lib/reads/together";

/** Who gives the approval of this vacancy, when some of its columns asks for one. Without any, where that is added. */
export function ApprovalSection({ draftId }: { draftId: string }) {
  const [asked, setAsked] = useState<{ id: string; yes: boolean } | null>(null), { readOnly } = useConfigLifecycle();
  useEffect(() => {
    let live = true;
    // If it cannot be known, whoever is chosen is shown all the same: it says nothing that is not true.
    void reach(together(loadVacancySettingsAction, draftId)).then(result => { if (live) setAsked({ id: draftId, yes: !result.ok || result.data.automations.some(rule => rule.kind === "approval" && rule.enabled) }); });
    return () => { live = false; };
  }, [draftId]);
  if (asked?.id !== draftId) return <span role="status" className="sr-only">Cargando quién da el visto bueno</span>;
  if (asked.yes) return <AnswererCard vacancyId={draftId} readOnly={readOnly} />;
  return <div><h4 className="text-[15px] leading-snug font-semibold">Quién da el visto bueno</h4>
    <p className="mt-0.5 text-sm text-pretty text-muted-foreground">Ninguna columna lo pide en esta vacante. Se agrega en <Link href={`/empresa/vacantes/${draftId}/configuracion/proceso`} className="font-medium text-foreground underline underline-offset-2">Proceso</Link>.</p></div>;
}
