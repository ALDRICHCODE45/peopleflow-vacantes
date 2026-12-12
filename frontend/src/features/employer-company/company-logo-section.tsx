"use client";

import { useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { ActionStatus } from "@/components/feedback/action-status";
import { dismissActionResult, notifyActionResult } from "@/components/feedback/notify";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { ImageField, type MediaRef } from "@/features/company-site/editor/media";
import { cn } from "@/lib/utils";
import type { Company } from "./api/company-client";
import type { CompanyLogo } from "./api/logo-client";
import { removeCompanyLogoAction, setCompanyLogoAction, type RemoveCompanyLogoState, type SetCompanyLogoState } from "./logo-actions";

/** The anchor the editor's publication checklist links to (`/empresa/configuracion#logo`). */
export const COMPANY_LOGO_ANCHOR = "logo";

/** First letter of the first two words: «Grupo Altavista» → «GA». */
export const initials = (name: string) => name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(word => Array.from(word)[0]).join("").toLocaleUpperCase("es-MX");

/** The company logo as a plain `<img>` (absolute backend URL, no Next image config), or the initials when there is none or it fails to load. */
export function CompanyLogoMark({ name, logoUrl, alt, className }: { name: string; logoUrl?: string; alt: string; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const show = logoUrl && failed !== logoUrl;
  return (
    <span className={cn("grid shrink-0 place-items-center overflow-hidden bg-background font-semibold tracking-wide ring-1 ring-border", className)}>
      {show
        // eslint-disable-next-line @next/next/no-img-element -- stored as an absolute media URL; next/image is not configured for it.
        ? <img src={logoUrl} alt={alt} className="size-full object-contain p-1" onError={() => setFailed(logoUrl)} />
        : <span aria-hidden="true">{initials(name)}</span>}
    </span>
  );
}

type Failure = Exclude<SetCompanyLogoState, { kind: "updated" }> | Exclude<RemoveCompanyLogoState, { kind: "removed" }>;
const UNCERTAIN = "No pudimos confirmar el cambio. Recarga la página para ver el logo actual.";
const FAILURE: Record<Failure["kind"], string> = {
  invalid_media: "Sube el logo de nuevo. La imagen no es un logo válido de tu empresa.",
  invalid: "Sube el logo de nuevo. No pudimos procesar la solicitud.",
  unauthenticated: "Inicia sesión en otra pestaña y vuelve a intentarlo.",
  forbidden: "Solo el dueño puede cambiar el logo de la empresa.",
  server_error: UNCERTAIN, no_response: UNCERTAIN, unrecognized_response: UNCERTAIN,
};

/**
 * Owner only: the current logo, «Quitar logo» and the shared logo uploader (PNG/WebP, crop, direct upload). The uploaded media
 * becomes the logo through PUT /v2/me/company/logo; the strip and this preview show the `logo_url` it returns.
 */
export function CompanyLogoSection({ company, onSaved, onRemoved }: { company: Company; onSaved: (logo: CompanyLogo) => void; onRemoved: () => void }) {
  const [pending, setPending] = useState<"save" | "remove" | null>(null);
  const [result, setResult] = useState<{ action: "save" | "remove"; ok: boolean } | null>(null);
  const [highlighted, setHighlighted] = useState(false);
  const busy = useRef(false);
  const alive = useRef(true);
  const section = useRef<HTMLElement>(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  // Arriving from the publication checklist: bring the uploader into view and move focus to it.
  useEffect(() => {
    if (window.location.hash !== `#${COMPANY_LOGO_ANCHOR}`) return;
    const node = section.current;
    node?.scrollIntoView?.({ block: "start" });
    node?.focus({ preventScroll: true });
    setHighlighted(true);
    const timer = setTimeout(() => setHighlighted(false), 2400);
    return () => clearTimeout(timer);
  }, []);

  function fail(action: "save" | "remove", next: Failure) {
    setResult({ action, ok: false });
    notifyActionResult({ key: "company-logo", type: "error", title: action === "save" ? "No se guardó el logo" : "No se quitó el logo", description: FAILURE[next.kind], reference: { ...next.reference, at: new Date().toISOString() } });
  }
  async function save(value: MediaRef) {
    if (!value || busy.current) return;
    busy.current = true; setPending("save"); setResult(null); dismissActionResult("company-logo");
    let next: SetCompanyLogoState;
    try { next = await setCompanyLogoAction(value.media_id); }
    catch { next = { kind: "no_response", reference: {} }; }
    busy.current = false;
    if (!alive.current) return;
    setPending(null);
    if (next.kind !== "updated") return fail("save", next);
    onSaved(next.logo);
    setResult({ action: "save", ok: true });
    notifyActionResult({ key: "company-logo", type: "success", title: "Logo actualizado.", description: "El logo de tu empresa quedó guardado." });
  }
  async function remove() {
    if (busy.current) return;
    busy.current = true; setPending("remove"); setResult(null); dismissActionResult("company-logo");
    let next: RemoveCompanyLogoState;
    try { next = await removeCompanyLogoAction(); }
    catch { next = { kind: "no_response", reference: {} }; }
    busy.current = false;
    if (!alive.current) return;
    setPending(null);
    if (next.kind !== "removed") return fail("remove", next);
    onRemoved();
    setResult({ action: "remove", ok: true });
    notifyActionResult({ key: "company-logo", type: "success", title: "Logo quitado.", description: "Agrega otro logo antes de volver a publicar tu sitio de empleo." });
  }

  const logo = company.logo_url;
  return (
    <section ref={section} id={COMPANY_LOGO_ANCHOR} tabIndex={-1} aria-labelledby="company-logo-heading" data-highlighted={highlighted || undefined}
      className="scroll-mt-24 rounded-[1.25rem] outline-none transition-shadow data-highlighted:ring-3 data-highlighted:ring-ring/40 focus-visible:ring-3 focus-visible:ring-ring/40">
      <h2 id="company-logo-heading" className="px-2 pb-2 font-heading text-xs font-semibold tracking-wide text-muted-foreground">Logo de la empresa</h2>
      <Card className="gap-4 px-4 py-4 md:px-5">
        <div className="flex flex-wrap items-center gap-4">
          <CompanyLogoMark name={company.name} logoUrl={logo} alt="Logo actual" className="size-20 rounded-2xl text-xl" />
          <div className="flex min-w-44 flex-1 flex-col gap-0.5">
            <p className="text-sm font-medium">{logo ? "Logo actual" : "Sin logo"}</p>
            <p className="text-sm text-muted-foreground">Aparece en tu sitio de empleo. Lo necesitas para publicarlo.</p>
          </div>
          {logo && <Button type="button" variant="outline" className="min-h-10 max-md:flex-1" disabled={pending !== null} aria-busy={pending === "remove"} onClick={() => void remove()}>
            {pending === "remove" ? <Spinner data-icon="inline-start" aria-hidden="true" /> : <Trash2 data-icon="inline-start" aria-hidden="true" />}{pending === "remove" ? "Quitando…" : "Quitar logo"}
          </Button>}
        </div>
        <div className="w-full max-w-sm">
          <ImageField kind="logo" label="Nuevo logo" description={logo ? "Reemplaza el logo actual." : "Sube el logo de tu empresa."} value={null} onChange={value => void save(value)} disabled={pending !== null} />
        </div>
        {result && !result.ok && <ActionStatus id="company-logo-status" tone="error" text={result.action === "save" ? "No se guardó · ver aviso" : "No se quitó · ver aviso"} />}
        {/* The toast is the visible confirmation; this line only serves assistive technology. */}
        {result?.ok && <div className="sr-only"><ActionStatus id="company-logo-status" tone="success" text={result.action === "save" ? "Logo actualizado." : "Logo quitado."} /></div>}
      </Card>
    </section>
  );
}
