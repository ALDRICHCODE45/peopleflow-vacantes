"use client";

import * as React from "react";
import Link from "next/link";
import { IconBriefcase, IconBuilding, IconChevronRight, IconFileCv, IconLogout, IconSearch, IconX } from "@tabler/icons-react";
import { PeopleFlowLogo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { BOARD_GUTTER } from "./board-frame";
import { BOARD_NAV } from "./board-nav";

/**
 * Full-screen phone menu of the public board (odd/tasks/public-board-chrome.md S11, L24–L27; artboard
 * design/board-mobile/01-compacto-con-marca.html frames i/j). Below 768 px only: a modal dialog over the whole viewport
 * that repeats the compact header row (logo · «Cerrar» in the place of «Menú»), locks the page scroll, keeps Tab inside
 * and closes on Escape or «Cerrar» (the header returns focus to «Menú»). Contents, 48 px rows: the site's
 * Vacantes · Buscar empleo · Deja tu CV · Para empresas (L28), one row «Ingresar: Candidato / Empresa» (visitor) or the account rows (signed in,
 * S1 + L11 «Configuración», then «Cerrar sesión»), and the theme control. The same structure is mirrored by the marketing
 * site's phone menu (L27 «Barra en sitio: Sí, en los dos»).
 */
export const PHONE_MENU_ID = "pf-board-phone-menu";

export type PhoneMenuLink = { title: string; href: string; icon: React.ReactNode };
export type PhoneMenuAccount =
  | { kind: "loading" }
  | { kind: "visitor"; signIn: Array<{ label: string; href: string }> }
  | { kind: "account"; name: string; detail: string | null; initials: string | null; links: PhoneMenuLink[]; pending: boolean; statusId?: string; onLogout: () => void };

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex='-1'])";

/** Compact capsule geometry shared with the header (board-header.tsx `CAPSULE` below md). */
export const PHONE_CAPSULE = "flex h-12.5 items-center gap-1 rounded-2xl border border-border/85 bg-card/94 p-0.75 pl-3";
/** 44 px header button («Menú» / «Cerrar»): icon + label. */
export const PHONE_HEADER_BUTTON = "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-transparent bg-transparent px-3 text-sm font-medium text-foreground outline-none hover:bg-foreground/5 focus-visible:ring-3 focus-visible:ring-ring/50 [&_svg]:size-[1.125rem]";
const ROW = "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-base font-medium text-foreground outline-none hover:bg-foreground/5 focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current]:bg-brand-selected aria-[current]:font-semibold aria-[current]:text-brand-selected-foreground [&_svg]:size-[1.125rem] [&_svg]:shrink-0 [&_svg]:text-muted-foreground aria-[current]:[&_svg]:text-brand-accent";
const OUTLINE = "inline-flex min-h-11 items-center justify-center rounded-xl border border-border bg-card px-4 text-sm font-semibold text-foreground outline-none hover:bg-foreground/5 focus-visible:ring-3 focus-visible:ring-ring/50";
const SEPARATOR = <div aria-hidden="true" className="mx-5 my-2 h-px bg-border" />;

export function PhoneMenu({ onClose, current, account }: { onClose: () => void; current: "page" | "true"; account: PhoneMenuAccount }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const closeRef = React.useRef<HTMLButtonElement>(null);

  // Modal: the page behind does not scroll (both scrolling roots), restored exactly as it was.
  React.useEffect(() => {
    const root = document.documentElement;
    const before = [root.style.overflow, document.body.style.overflow];
    root.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => { root.style.overflow = before[0]; document.body.style.overflow = before[1]; };
  }, []);

  // Tab stays inside: the last control wraps to the first and Shift+Tab back (Escape is the header's).
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab" || !ref.current) return;
    const nodes = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (!nodes.length) return;
    const first = nodes[0], last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };

  const signedIn = account.kind === "account";
  return <div ref={ref} id={PHONE_MENU_ID} role="dialog" aria-modal="true" aria-label="Menú" onKeyDown={onKeyDown}
    // Following any link closes the menu, even when the path doesn't change («Vacantes» on /vacantes?q=…).
    onClick={event => { if ((event.target as Element).closest("a[href]")) onClose(); }}
    className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-background text-foreground md:hidden">
    <div className={cn("shrink-0 pt-1.5", BOARD_GUTTER)}>
      <div className={PHONE_CAPSULE}>
        <a href={BOARD_NAV.employers.href} aria-label="PeopleFlow, ir al sitio de PeopleFlow" className="mr-auto inline-flex min-h-11 shrink-0 items-center rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <PeopleFlowLogo className="h-6 w-auto" />
        </a>
        <button ref={closeRef} type="button" aria-label="Cerrar menú" onClick={onClose} className={PHONE_HEADER_BUTTON}>
          <IconX aria-hidden="true" />Cerrar
        </button>
      </div>
    </div>

    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pt-2 pb-6">
      {account.kind === "account" && <>
        <div className="flex items-center gap-3 px-6 pt-3 pb-1">
          {account.initials && <Avatar className="size-10"><AvatarFallback className="bg-brand-selected text-sm font-bold text-brand-accent">{account.initials}</AvatarFallback></Avatar>}
          <span className="grid min-w-0">
            <b className="truncate text-base font-semibold">{account.name}</b>
            {account.detail && <small className="truncate text-sm text-muted-foreground">{account.detail}</small>}
          </span>
        </div>
        <nav aria-label="Tu cuenta" className="grid px-3 py-2">
          {account.links.map(item => <Link key={item.title} href={item.href} className={ROW}>{item.icon}{item.title}</Link>)}
        </nav>
        {SEPARATOR}
      </>}

      <nav aria-label="Sitio" className="grid px-3 py-2">
        <Link href={BOARD_NAV.board.href} aria-current={current} className={ROW}><IconSearch aria-hidden="true" />{BOARD_NAV.board.label}</Link>
        {!signedIn && <a href={BOARD_NAV.jobs.options[0].href} className={ROW}>
          <IconBriefcase aria-hidden="true" />{BOARD_NAV.jobs.options[0].title}<small className="ml-auto text-sm font-normal text-muted-foreground">Con registro</small>
        </a>}
        {!signedIn && <a href={BOARD_NAV.jobs.options[1].href} className={ROW}>
          <IconFileCv aria-hidden="true" />{BOARD_NAV.jobs.options[1].title}<small className="ml-auto text-sm font-normal text-muted-foreground">Sin registro</small>
        </a>}
        <a href={BOARD_NAV.employers.href} className={ROW}>
          <IconBuilding aria-hidden="true" />{BOARD_NAV.employers.label}<IconChevronRight aria-hidden="true" className="ml-auto size-4!" />
        </a>
      </nav>

      {SEPARATOR}
      {account.kind === "loading" && <div aria-busy="true" className="px-6 py-1">
        <Skeleton aria-hidden="true" className="h-11 w-full rounded-xl" />
        <span role="status" className="sr-only">Cargando tu sesión</span>
      </div>}
      {account.kind === "visitor" && <div role="group" aria-labelledby="pf-board-pm-signin" className="flex min-h-12 flex-wrap items-center gap-2 py-1 pr-5 pl-6">
        <span id="pf-board-pm-signin" className="mr-auto text-base font-medium">Ingresar</span>
        {account.signIn.map(link => <a key={link.label} href={link.href} className={OUTLINE}>{link.label}</a>)}
      </div>}

      {account.kind !== "account" && SEPARATOR}
      <div className="flex min-h-12 items-center gap-2 py-1 pr-5 pl-6">
        <span className="mr-auto text-base font-medium">Tema</span>
        <ThemeToggle className="size-11 rounded-xl border-border bg-card/40 text-muted-foreground hover:text-foreground dark:bg-card/40" />
      </div>

      {account.kind === "account" && <div className="grid px-3 pt-1">
        <button type="button" disabled={account.pending} aria-busy={account.pending || undefined} aria-describedby={account.statusId} onClick={account.onLogout} className={cn(ROW, "disabled:opacity-50")}>
          {account.pending ? <Spinner aria-hidden="true" /> : <IconLogout aria-hidden="true" />}Cerrar sesión
        </button>
      </div>}
    </div>
  </div>;
}
