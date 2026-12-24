"use client";

import type { CSSProperties, ReactNode } from "react";
import { CircleAlert, CircleCheck, Eye, Moon, Sun } from "lucide-react";
import { cn } from "cn";
import { CompanyLogoTile } from "@/components/brand/company-logo-tile";
import { LOGO_BEST_PX, type LogoIssue } from "./logo-upload";

/*
 * Pieces of the logo sheet (design/company-logo-settings/02). The previews and the stage paint fixed samples of the system's light
 * and dark tokens (design/system.md), so the owner sees both backgrounds whatever the app theme is.
 */
const LIGHT = { "--background": "#F7F5FB", "--card": "#FFFFFF", "--foreground": "#1A1626", "--muted": "#F1EEF7", "--muted-foreground": "#6B6480", "--border": "#E4DFF0" } as CSSProperties;
const DARK = { "--background": "#0C0912", "--card": "#15121F", "--foreground": "#F6F2FF", "--muted": "#171226", "--muted-foreground": "#A79FBF", "--border": "#262233" } as CSSProperties;

/** The requirements, said before the pick (L2); the one that failed turns red and swaps its check for an alert. */
export function LogoRequirements({ id, failed }: { id: string; failed?: LogoIssue["kind"] }) {
  const items: { key: string; text: string; bad: boolean }[] = [
    { key: "type", text: "PNG o WebP (conservan el fondo transparente)", bad: failed === "type" },
    { key: "big", text: "Hasta 5 MB", bad: failed === "big" },
    { key: "small", text: `Mínimo 64 px por lado; se ve mejor desde ${LOGO_BEST_PX} px`, bad: failed === "small" || failed === "huge" },
    { key: "clear", text: "Fondo transparente, recomendado", bad: false },
  ];
  return (
    <ul id={id} aria-label="Requisitos del logo" className="flex flex-col gap-1.5">
      {items.map(item => (
        <li key={item.key} data-requirement={item.key} data-invalid={item.bad || undefined}
          className={cn("flex items-start gap-2 text-xs leading-4 text-muted-foreground", item.bad && "font-medium text-status-danger")}>
          {item.bad ? <CircleAlert aria-hidden="true" className="size-3.5 shrink-0" /> : <CircleCheck aria-hidden="true" className="size-3.5 shrink-0" />}
          <span>{item.text}{item.bad && <span className="sr-only"> (no se cumple)</span>}</span>
        </li>
      ))}
    </ul>
  );
}

/** An error that says what failed (bold) and what to do; `role="alert"` so it is announced when it appears. */
export function LogoAlert({ id, icon, title, detail }: { id?: string; icon?: ReactNode; title: string; detail: string }) {
  return (
    <p id={id} role="alert" className="flex items-start gap-2.5 rounded-2xl border border-status-danger/30 bg-status-danger/8 p-3 text-sm text-foreground">
      <span aria-hidden="true" className="mt-0.5 text-status-danger [&_svg]:size-4">{icon ?? <CircleAlert />}</span>
      <span><b className="font-semibold">{title}</b> {detail}</span>
    </p>
  );
}

/** Step pills: «Elegir archivo» → «Revisar y guardar». */
export function LogoSteps({ current }: { current: 1 | 2 }) {
  return (
    <ol aria-label="Pasos" className="mt-1.5 flex flex-wrap gap-1.5">
      {["Elegir archivo", "Revisar y guardar"].map((label, index) => {
        const active = current === index + 1;
        return (
          <li key={label} aria-current={active ? "step" : undefined}
            className={cn("flex items-center gap-1.5 rounded-full py-1 pr-2.5 pl-1 text-xs font-medium", active ? "bg-brand-selected font-semibold text-brand-selected-foreground" : "bg-muted text-muted-foreground")}>
            <span aria-hidden="true" className={cn("grid size-5 place-items-center rounded-full text-[11px]", active ? "bg-selection text-selection-foreground" : "bg-card ring-1 ring-control-edge ring-inset")}>{index + 1}</span>
            {label}
          </li>
        );
      })}
    </ol>
  );
}

/** The whole file on a light checkerboard (the transparent areas show), never cropped. */
export function LogoStage({ src, label, tag }: { src: string; label: string; tag?: ReactNode }) {
  return (
    <div style={LIGHT} className="relative grid h-40 place-items-center overflow-hidden rounded-[18px] bg-[repeating-conic-gradient(var(--muted)_0_25%,var(--card)_0_50%)] bg-size-[16px_16px] ring-1 ring-border">
      {/* A local object URL or the stored media URL; next/image is not configured for either. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={label} className="h-[74%] w-[70%] object-contain" />
      {tag && <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-lg bg-card px-2 py-0.5 text-xs font-medium text-foreground ring-1 ring-border [&_svg]:size-3">{tag}</span>}
    </div>
  );
}

export const stageTag = { preview: <><Eye aria-hidden="true" />Vista previa · aún no se guarda</>, uploaded: <><CircleCheck aria-hidden="true" />Subido · falta guardar</> };

function PreviewColumn({ theme, name, logoUrl, logoSize }: { theme: "light" | "dark"; name: string; logoUrl?: string | null; logoSize?: number }) {
  const Icon = theme === "light" ? Sun : Moon;
  return (
    <div data-preview-theme={theme} style={theme === "light" ? LIGHT : DARK} className="flex min-w-0 flex-col gap-2.5 rounded-[14px] bg-background p-2.5 text-foreground ring-1 ring-border">
      <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><Icon aria-hidden="true" className="size-3" />{theme === "light" ? "Fondo claro" : "Fondo oscuro"}</span>
      <div role="img" aria-label={`Encabezado de tu sitio de empleo con tu logo y el nombre ${name}, en fondo ${theme === "light" ? "claro" : "oscuro"}`}
        className="flex min-w-0 items-center gap-2 rounded-xl bg-card p-2 text-[13px] leading-[18px] font-semibold ring-1 ring-border">
        <CompanyLogoTile name={name} logoUrl={logoUrl} size="mini" shape="auto" decorative logoSize={logoSize} />
        <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
      </div>
      <div role="img" aria-label={`Tarjeta de vacante con tu logo, en fondo ${theme === "light" ? "claro" : "oscuro"}`}
        className="flex min-w-0 items-start gap-2 rounded-xl bg-card px-2 py-2.5 ring-1 ring-border">
        <CompanyLogoTile name={name} logoUrl={logoUrl} size="header" decorative logoSize={logoSize} />
        <span className="flex min-w-0 flex-col">
          <b className="text-[13px] leading-[18px] font-semibold">Título de tu vacante</b>
          <span className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{name}</span>
        </span>
      </div>
    </div>
  );
}

/** «Así lo ven los candidatos»: the careers header and a vacancy card, on light and dark, side by side. */
export function CandidatePreviews({ name, logoUrl, logoSize }: { name: string; logoUrl?: string | null; logoSize?: number }) {
  return (
    <section aria-label="Así lo ven los candidatos" className="flex flex-col gap-2.5">
      <p className="text-sm font-semibold">Así lo ven los candidatos</p>
      <div className="grid grid-cols-2 gap-2.5 max-[22rem]:grid-cols-1">
        <PreviewColumn theme="light" name={name} logoUrl={logoUrl} logoSize={logoSize} />
        <PreviewColumn theme="dark" name={name} logoUrl={logoUrl} logoSize={logoSize} />
      </div>
    </section>
  );
}
