"use client";

import * as React from "react";
import Link from "next/link";
import { cn } from "cn";
import { ChevronRight, Menu, X } from "lucide-react";

import { PeopleFlowLogo } from "@/components/brand/logo";
import { IngresarMenu } from "@/components/navigation/IngresarMenu";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { buttonVariants } from "@/components/ui/button";

export type NavbarMode = "candidate" | "marketing" | "candidate-marketing" | "public";

// Shared layout constants matching PublicShell's reference geometry
const containerClass = "mx-auto w-full max-w-6xl px-6";
const focusRing =
  "rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

// Every navbar mode shares one >=40px pointer target, so a link's text height
// is never the hit box: brand marks and plain-text destinations both carry it.
const navTarget = "inline-flex min-h-10 items-center";

// One detached floating capsule shared by the marketing landing and every
// public browsing route. The sticky outer shell owns positioning (and, in
// marketing, the `.scrolled` state class); the inner surface owns the detached
// frame. Border/background/depth use semantic Tailwind defaults so the capsule
// reads correctly outside `.pf-reference-landing`, while the landing's more
// specific scoped CSS may still retune those tokens.
const floatingShellClass =
  "pointer-events-none sticky top-0 z-50 px-3 pt-3 sm:px-6 sm:pt-4";
const floatingSurfaceClass =
  "pointer-events-auto mx-auto flex max-w-[1280px] items-center justify-between rounded-2xl border border-border/80 bg-background/70 px-3 py-2.5 shadow-lg backdrop-blur-md transition-colors duration-300 sm:px-5 sm:py-3";

const CandidateNavbar = React.memo(function CandidateNavbar() {
  return (
    <header className="sticky top-0 z-30 border-b border-border/70 bg-background/70 backdrop-blur-xl">
      <div className={`${containerClass} flex h-16 items-center gap-6`}>
        {/* Brand */}
        <Link
          href="/"
          aria-label="PeopleFlow"
          className={`${focusRing} ${navTarget} shrink-0`}
        >
          <PeopleFlowLogo className="h-6 w-auto" />
        </Link>

        {/* Candidate mode: single Vacantes reference nav link */}
        <nav aria-label="Navegación principal">
          <Link
            href="/vacantes"
            className={`${focusRing} ${navTarget} text-sm font-medium text-muted-foreground transition-colors hover:text-foreground`}
          >
            Vacantes
          </Link>
        </nav>

        <div className="ml-auto flex items-center gap-3">
          <ThemeToggle className="size-11" />
        </div>
      </div>
    </header>
  );
});

// Marketing nav: only destinations that really exist are listed. `Vacantes` is
// the real board route; `Producto` and `Soluciones` point at sections that are
// rendered by the landing itself, and the primary CTA opens the employer
// sign-up. Unsupported placeholder entries are intentionally absent until
// truthful content exists, so no fake link survives here.
const MARKETING_NAV_LINKS = [
  { label: "Vacantes", href: "/vacantes" },
  { label: "Producto", href: "#producto" },
  { label: "Soluciones", href: "#soluciones" },
  { label: "Para candidatos", href: "/candidatos" },
] as const;

const CANDIDATE_MARKETING_NAV_LINKS = [
  { label: "Vacantes", href: "/vacantes" },
  { label: "Cómo funciona", href: "#soluciones" },
  { label: "Oportunidades", href: "#producto" },
  { label: "Para empresas", href: "/" },
] as const;

// In-page targets stay plain anchors: the browser owns the hash jump and the
// section `scroll-margin`, so the router never has to emulate anchor scrolling.
const marketingLinkClass = `transition hover:text-ink ${navTarget}`;

type MarketingLink = { readonly label: string; readonly href: string };

// In-page anchors stay plain `<a>`; routes go through Next Link.
function MarketingAnchor({ link, className, onClick, children }: { link: MarketingLink; className: string; onClick?: () => void; children: React.ReactNode }) {
  return link.href.startsWith("#") ? (
    <a href={link.href} className={className} onClick={onClick}>{children}</a>
  ) : (
    <Link href={link.href} className={className} onClick={onClick}>{children}</Link>
  );
}

/**
 * Below xl the marketing header is one solid bar (brand, Ingresar, menu). The
 * nav destinations, the theme control and the primary CTA move into a
 * disclosure panel: the button owns aria-expanded/aria-controls, Escape and an
 * outside press close it (focus returns to the button on Escape), and choosing
 * a destination closes it. The panel renders only while open, so the closed DOM
 * keeps a single theme control and CTA; `xl:hidden` retires both on desktop.
 */
function useMarketingMenu() {
  const [open, setOpen] = React.useState(false);
  const panelId = React.useId();
  const buttonRef = React.useRef<HTMLButtonElement>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const close = React.useCallback(() => setOpen(false), []);
  const toggle = React.useCallback(() => setOpen((value) => !value), []);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  return { open, panelId, buttonRef, panelRef, close, toggle };
}

type MarketingMenuState = ReturnType<typeof useMarketingMenu>;

function MarketingMenuButton({ menu }: { menu: MarketingMenuState }) {
  return (
    <button
      ref={menu.buttonRef}
      type="button"
      aria-expanded={menu.open}
      aria-controls={menu.panelId}
      aria-label={menu.open ? "Cerrar menú" : "Abrir menú"}
      onClick={menu.toggle}
      className="ml-2 grid size-11 shrink-0 place-items-center rounded-xl border border-line bg-surface text-ink transition-colors hover:border-brand/60 xl:hidden"
    >
      {menu.open ? <X aria-hidden="true" className="size-5" /> : <Menu aria-hidden="true" className="size-5" />}
    </button>
  );
}

function MarketingMenuPanel({ menu, candidate, links }: { menu: MarketingMenuState; candidate: boolean; links: readonly MarketingLink[] }) {
  if (!menu.open) return null;
  return (
    <div
      ref={menu.panelRef}
      id={menu.panelId}
      data-pf-nav-menu=""
      className="pointer-events-auto absolute inset-x-0 top-full border-b border-line bg-base px-4 pt-1 pb-4 shadow-lg xl:hidden"
    >
      <nav aria-label="Menú principal">
        <ul>
          {links.map((link) => (
            <li key={link.label} className="border-b border-line">
              <MarketingAnchor link={link} onClick={menu.close} className="flex min-h-12 items-center justify-between rounded-md text-[16px] font-semibold text-ink">
                {link.label}
                <ChevronRight aria-hidden="true" className="size-4 text-muted" />
              </MarketingAnchor>
            </li>
          ))}
        </ul>
      </nav>
      <div className="mt-4 flex items-center gap-2.5">
        <ThemeToggle className="size-11 shrink-0 border-line bg-surface/40 text-muted hover:border-brand/60 hover:bg-surface/60 hover:text-ink" />
        <a
          href={candidate ? "/vacantes" : "/empresa/registro"}
          onClick={menu.close}
          className="btn btn-primary flex min-h-11 flex-1 items-center justify-center rounded-xl bg-brand px-4 text-[15px] font-semibold text-white"
        >
          {candidate ? "Explorar vacantes" : "Empezar gratis"}
        </a>
      </div>
    </div>
  );
}

const MarketingNavbar = React.memo(function MarketingNavbar({ candidate = false }: { candidate?: boolean }) {
  const links = candidate ? CANDIDATE_MARKETING_NAV_LINKS : MARKETING_NAV_LINKS;
  const menu = useMarketingMenu();
  return (
    <header id="nav" data-pf-marketing-navbar={candidate ? undefined : ""} data-pf-candidate-marketing-navbar={candidate ? "" : undefined} className={floatingShellClass}>
      {/* Detached floating capsule: the sticky shell above owns positioning and
          the `scrolled` state class while this inner surface owns the visual
          treatment, so the header can breathe on every side. */}
      <nav
        data-pf-nav-floating=""
        className={floatingSurfaceClass}
      >
        <div className="flex items-center gap-10">
          <Link
            href={candidate ? "/candidatos" : "/"}
            aria-label="PeopleFlow"
            className={`${navTarget} shrink-0 select-none max-xl:min-h-11`}
          >
            <PeopleFlowLogo className="h-7 w-auto" />
          </Link>
          <ul className="hidden items-center gap-6 text-[15px] text-muted xl:flex">
            {links.map((link) => (
              <li key={link.label}>
                <MarketingAnchor link={link} className={marketingLinkClass}>
                  {link.label}
                </MarketingAnchor>
              </li>
            ))}
          </ul>
        </div>
        {/* Below xl the bar keeps brand, Ingresar and the menu button; the
            theme control and CTA move into the menu panel. */}
        <div className="ml-auto flex items-center gap-1.5 sm:gap-4">
          <IngresarMenu compactOnMobile={false} className="pf-nav-ingresar text-[15px] font-normal text-muted hover:text-ink max-xl:min-h-11 max-xl:font-semibold" />
          <ThemeToggle className="hidden size-10 border-line bg-surface/40 text-muted hover:border-brand/60 hover:bg-surface/60 hover:text-ink xl:inline-flex" />
          <a
            href={candidate ? "/vacantes" : "/empresa/registro"}
            className="btn btn-primary hidden min-h-10 whitespace-nowrap rounded-xl bg-brand px-3 py-2.5 text-[13px] font-semibold text-white sm:px-5 sm:text-[14px] xl:inline"
          >
            {candidate ? "Explorar vacantes" : "Empezar gratis"}
          </a>
        </div>
        <MarketingMenuButton menu={menu} />
      </nav>
      <MarketingMenuPanel menu={menu} candidate={candidate} links={links} />
    </header>
  );
});

const CandidateMarketingNavbar = React.memo(function CandidateMarketingNavbar() {
  return <MarketingNavbar candidate />;
});

// Public mode reuses the marketing capsule for every browsing route rendered
// through `PublicShell` (board, canonical detail, company careers). Only
// destinations that really exist are listed: the brand home, the board, the
// shared Ingresar menu, the shared theme
// control, and the publish CTA. The unsupported `Recursos` placeholder is gone
// entirely, so every public anchor leads somewhere real.
const PublicNavbar = React.memo(function PublicNavbar() {
  return (
    <header data-pf-public-navbar="" className={floatingShellClass}>
      <nav
        data-pf-nav-floating=""
        aria-label="Navegación principal"
        className={floatingSurfaceClass}
      >
        <div className="flex items-center gap-6 sm:gap-10">
          <Link
            href="/"
            aria-label="PeopleFlow"
            className={`${focusRing} ${navTarget} shrink-0 select-none`}
          >
            <PeopleFlowLogo className="h-6 w-auto" />
          </Link>
          {/* Desktop destinations only: hidden below md so the 375px capsule
              keeps brand, Ingresar, theme, and the publish CTA reachable. A
              plain flex group (no `list` role) keeps the board's own list
              landmark unique for assistive tech and tests. */}
          <div
            data-pf-public-nav-links=""
            className="hidden items-center gap-6 text-sm md:flex"
          >
            <Link
              href="/vacantes"
              className={`${focusRing} ${navTarget} font-semibold text-foreground transition-colors hover:text-foreground`}
            >
              Vacantes
            </Link>
          </div>
        </div>
        <div className="flex items-center gap-1.5 sm:gap-3">
          {/* Shared dual-login menu: one visible trigger for both audiences. */}
          <IngresarMenu className={focusRing} />
          <ThemeToggle className="size-10" />
          {/* Below sm the CTA compacts its padding/typography, never its label,
              so the public capsule fits 375px without overflow. */}
          <Link
            href="/empresa/vacantes/borradores/nuevo"
            className={cn(
              buttonVariants({ size: "lg" }),
              "min-h-10 max-sm:px-2.5 max-sm:text-[13px]",
            )}
          >
            Publicar vacante
          </Link>
        </div>
      </nav>
    </header>
  );
});

/**
 * Shared PeopleFlow navbar.
 *
 * - `candidate` mode: brand + single Vacantes link + theme toggle.
 *   No hamburger, no extra CTAs, no mobile menu.
 *
 * - `marketing` mode: the detached floating capsule inside the sticky `#nav`
 *   shell, carrying the brand, `Vacantes` -> `/vacantes`, the in-page
 *   `Producto` -> `#producto` and `Soluciones` -> `#soluciones` anchors, the
 *   shared Ingresar menu, the shared theme control, and the primary
 *   `Empezar gratis` -> `/empresa/registro` CTA. Every entry leads somewhere real;
 *   unsupported links are not rendered at all. The Ingresar menu keeps both
 *   login destinations in one shared popup, so no login anchor is duplicated
 *   here.
 *
 * - `public` mode: the same detached floating capsule on every public browsing
 *   route rendered through `PublicShell` (board, canonical detail, company
 *   careers), carrying the brand home, `Vacantes` -> `/vacantes`,
 *   the shared Ingresar menu, the shared
 *   theme control, and `Publicar vacante` -> `/empresa/vacantes/borradores/nuevo`
 *   (the canonical draft editor). Desktop destinations collapse below md;
 *   the retained controls stay reachable at
 *   375px. No placeholder link survives.
 *
 * All modes share the same theme control. The component is a client boundary
 * because ThemeToggle is a client leaf; the static landing content remains
 * outside this client boundary.
 */
export function PeopleFlowNavbar({ mode = "candidate" }: { mode?: NavbarMode }) {
  if (mode === "marketing") {
    return <MarketingNavbar />;
  }
  if (mode === "public") {
    return <PublicNavbar />;
  }
  if (mode === "candidate-marketing") {
    return <CandidateMarketingNavbar />;
  }
  return <CandidateNavbar />;
}
