"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  IconBookmark, IconBriefcase, IconFileCv, IconLayoutDashboard, IconLogout, IconMenu2, IconPlus, IconSettings, IconUserCircle, IconX,
} from "@tabler/icons-react";
import { ArrowLeftIcon, ChevronDownIcon } from "lucide-react";
import { PeopleFlowLogo } from "@/components/brand/logo";
import { ActionStatus } from "@/components/feedback/action-status";
import { notifyActionResult } from "@/components/feedback/notify";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { useCandidateViewer } from "@/components/candidate-dashboard/candidate-viewer";
import { useIdentity } from "@/features/identity/identity-session";
import { CANDIDATE_HOME, panelPathForRole } from "@/features/identity/panel-destination";
import { candidateAuthHref } from "@/features/identity/return-to";
import { clearRoleHint } from "@/features/identity/role-hint";
import { signOutWithAudit } from "@/lib/audit/sign-out";
import { cn } from "@/lib/utils";
import { BOARD_CAPSULE_WIDTH, BOARD_GUTTER } from "./board-frame";
import { BOARD_NAV } from "./board-nav";
import { PHONE_MENU_ID, PhoneMenu, type PhoneMenuAccount } from "./board-phone-menu";
import { usePhoneViewport } from "./phone-viewport";

/**
 * Connected header of the public board (odd/tasks/public-board-chrome.md S6, L12–L14; artboard
 * design/public-board-chrome/04-barra-conectada.html without the audience switch and «Crear cuenta»): the marketing site's
 * floating capsule (marketing/src/components/Header.astro + MobileMenu.astro) with «Vacantes» as the current item.
 *
 * Desktop (≥ 1280): logo · Para empresas · Busca empleo ▾ · Vacantes … session slot · theme. Below 1280: logo · theme · menu,
 * and the menu holds the same items in the same order, with «Ingresar» (or «Tu cuenta») where the site has it.
 *
 * Everything but the session slot is static, so the server HTML is the same for every viewer (cacheable, S7): the slot
 * resolves on the client inside a fixed width (no shift) and nothing here reads cookies, headers or search params.
 * The site's dropdowns are disclosures (buttons + panels, scripts/disclosure.ts): one open at a time, Escape closes and
 * returns focus, a click or focus outside closes. The account control is a real menu (actions such as «Cerrar sesión»).
 *
 * Phones (below 768 px, S11 «Compacto con marca», L26–L27): the same HTML, compacted by `max-md:` classes to a 56 px
 * header (6 px + a 50 px capsule; logo 24 px high in a 44 px target; «Menú» with its label; the theme moves into the menu),
 * and «Menú» opens the full-screen modal menu (board-phone-menu.tsx) instead of S6's panel, which stays for 768–1279.
 */
type Panel = "jobs" | "signin" | "menu";
const IDS: Record<Panel, string> = { jobs: "pf-board-nav-jobs", signin: "pf-board-nav-signin", menu: "pf-board-mobile-menu" };

export function PublicBoardHeader() {
  const pathname = usePathname() ?? "/vacantes";
  const [open, setOpen] = React.useState<Panel | null>(null);
  const root = React.useRef<HTMLElement>(null);
  const buttons = React.useRef<Partial<Record<Panel, HTMLButtonElement | null>>>({});
  const panels = React.useRef<Partial<Record<Panel, HTMLElement | null>>>({});
  const session = useBoardSession();
  const phone = usePhoneViewport();
  const phoneMenu = React.useRef<HTMLDivElement>(null);

  // A navigation (client or full) closes whatever was open.
  React.useEffect(() => { setOpen(null); }, [pathname]);
  // Leaving the phone range closes the phone menu (its lock goes with it); S6's panel never opens in its place.
  const wasPhone = React.useRef(phone);
  React.useEffect(() => {
    if (wasPhone.current !== phone) setOpen(current => current === "menu" ? null : current);
    wasPhone.current = phone;
  }, [phone]);
  React.useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(null); };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const toggle = (panel: Panel) => setOpen(current => current === panel ? null : panel);
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== "Escape" || !open) return;
    event.preventDefault();
    const button = buttons.current[open];
    setOpen(null);
    button?.focus();
  };
  const onBlur = (event: React.FocusEvent) => {
    const next = event.relatedTarget as Node | null;
    if (!open || !next) return;
    if (buttons.current[open]?.contains(next) || panels.current[open]?.contains(next) || phoneMenu.current?.contains(next)) return;
    setOpen(null);
  };
  const disclosure = (panel: Panel) => ({
    ref: (node: HTMLButtonElement | null) => { buttons.current[panel] = node; },
    type: "button" as const,
    "aria-expanded": open === panel,
    "aria-controls": panel === "menu" && phone ? PHONE_MENU_ID : IDS[panel],
    onClick: () => toggle(panel),
  });
  const panelProps = (panel: Panel) => ({
    ref: (node: HTMLElement | null) => { panels.current[panel] = node; },
    id: IDS[panel],
    hidden: open !== panel || (panel === "menu" && phone),
  });
  // A vacancy below `lg` (odd/tasks/vacancy-phone.md S3): the bar stays on top with the way back, the title and «Compartir».
  const reading = /^\/vacantes\/[^/]+$/u.test(pathname);
  const boardCurrent = pathname === BOARD_NAV.board.href ? "page" as const : "true" as const;

  const phoneAccount = phoneMenuAccount(session, open === "menu" && phone);
  return <header ref={root} data-pf-board-header="" onKeyDown={onKeyDown} onBlur={onBlur} className={cn("relative z-40 pt-3 max-md:pt-1.5 xl:pt-4", BOARD_GUTTER, reading && READING_BAR)}>
    <div data-pf-board-capsule="" className={cn(CAPSULE, reading && READING_CAPSULE)}>
      {reading && <>
        <Link href={BOARD_NAV.board.href} aria-label="Volver a vacantes" className={READING_BACK}><ArrowLeftIcon aria-hidden="true" className="size-5" /></Link>
        {/* Filled by the vacancy (features/jobs/components/vacancy-reading-header.tsx); the h1 is the one that is announced. */}
        <span data-pf-board-title="" aria-hidden="true" className="min-w-0 flex-1 text-[15px] font-semibold text-foreground lg:hidden" />
        <div data-pf-board-share="" className="flex size-11 shrink-0 lg:hidden" />
      </>}
      <a href={BOARD_NAV.employers.href} aria-label="PeopleFlow, ir al sitio de PeopleFlow" className={cn(BRAND, reading && "max-lg:hidden")}>
        <PeopleFlowLogo className="h-7 w-auto max-md:h-6" />
      </a>

      <nav aria-label="Principal" className="mr-auto hidden items-center gap-0.5 xl:flex">
        <a href={BOARD_NAV.employers.href} className={NAV_ITEM}>{BOARD_NAV.employers.label}</a>
        <div className="relative">
          <button {...disclosure("jobs")} className={NAV_ITEM}>{BOARD_NAV.jobs.label}<Chevron /></button>
          <div {...panelProps("jobs")} className={cn(PANEL, "-left-2 w-[340px]")}>
            {BOARD_NAV.jobs.options.map(option => <a key={option.title} href={option.href} className={PANEL_OPTION}>
              <b className={OPTION_TITLE}>{option.title}</b>
              <small className="text-[13px] leading-[1.4] text-muted-foreground">{option.description}</small>
            </a>)}
          </div>
        </div>
        <Link href={BOARD_NAV.board.href} aria-current={boardCurrent} className={NAV_ITEM}>{BOARD_NAV.board.label}</Link>
      </nav>

      {/* The only viewer-dependent part: same footprint in every state, resolved on the client. */}
      <div data-pf-session-slot="" className="hidden w-44 shrink-0 items-center justify-end xl:flex">
        {session.viewer === "loading" ? <SessionPlaceholder />
          : session.viewer === "visitor" ? <div className="relative">
            <button {...disclosure("signin")} className={NAV_ITEM}>Ingresar<Chevron /></button>
            <div {...panelProps("signin")} className={cn(PANEL, "right-0 w-[200px]")}>
              {signInLinks(open === "signin").map(link => <a key={link.label} href={link.href} className={PANEL_OPTION}><b className={OPTION_TITLE}>{link.label}</b></a>)}
            </div>
          </div>
          : <AccountMenu session={session} />}
      </div>

      <ThemeToggle className="size-10 rounded-lg border-border bg-card/40 text-muted-foreground hover:text-foreground max-xl:size-11 max-md:hidden dark:bg-card/40" />

      <button {...disclosure("menu")} aria-label="Menú" className={MENU_BUTTON}>
        {open === "menu" && !phone ? <IconX aria-hidden="true" className="size-[18px]" /> : <IconMenu2 aria-hidden="true" className="size-[18px]" />}
        <span className="md:hidden">Menú</span>
      </button>
    </div>
    {open === "menu" && phone && <div ref={phoneMenu}>
      <PhoneMenu current={boardCurrent} account={phoneAccount} onClose={() => { setOpen(null); buttons.current.menu?.focus(); }} />
    </div>}

    <nav {...panelProps("menu")} aria-label="Principal (móvil)" className={MOBILE_PANEL}>
      <MobileOption href={BOARD_NAV.employers.href} title={BOARD_NAV.employers.label} description={BOARD_NAV.employers.description} />
      <p className={MOBILE_GROUP} id="pf-board-m-jobs">{BOARD_NAV.jobs.label}</p>
      <ul aria-labelledby="pf-board-m-jobs" className="grid gap-2.5">
        {BOARD_NAV.jobs.options.map(option => <li key={option.title}><MobileOption href={option.href} title={option.title} description={option.description} /></li>)}
      </ul>
      <MobileOption href={BOARD_NAV.board.href} title={BOARD_NAV.board.label} current={boardCurrent} internal />
      <MobileSession session={session} open={open === "menu"} />
    </nav>

    {session.failed && <div className="sr-only"><ActionStatus id={session.statusId} tone="error" text="No se cerró la sesión. Intenta nuevamente desde el menú." /></div>}
  </header>;
}

// Geometry and tokens of marketing/src/components/Header.astro, MobileMenu.astro and styles/global.css (.icon-btn, .btn-ghost);
// width: the site's content box (board-frame.ts, S8).
const CAPSULE = cn(
  BOARD_CAPSULE_WIDTH,
  "relative flex min-h-[60px] items-center gap-1.5 rounded-[18px] border border-border/85 bg-card/94 py-2 pr-2 pl-4 xl:pl-5",
  // S11 phones: the 50 px capsule (rem units: it grows with the phone's text size like the artboard's).
  "max-md:h-12.5 max-md:min-h-0 max-md:gap-1 max-md:rounded-2xl max-md:p-0.75 max-md:pl-3",
  "shadow-[inset_0_1px_0_color-mix(in_srgb,var(--foreground)_4%,transparent),0_10px_30px_-24px_color-mix(in_srgb,var(--foreground)_70%,transparent)]",
  "backdrop-blur-[16px] backdrop-saturate-[1.2]",
);
/** On a vacancy the bar is flat and full-width below `lg`: the text passes behind it, not around a floating capsule. */
const READING_BAR = "max-lg:sticky max-lg:top-0 max-lg:bg-background";
const READING_CAPSULE = "max-lg:border-transparent max-lg:bg-transparent max-lg:px-0 max-lg:shadow-none max-lg:backdrop-filter-none";
const READING_BACK = "-ml-3 inline-grid size-11 shrink-0 place-items-center rounded-xl text-foreground outline-none transition-transform active:scale-95 active:bg-foreground/5 focus-visible:pf-focus-outline motion-reduce:transition-none lg:hidden";
const BRAND = "mr-auto inline-flex min-h-10 shrink-0 items-center rounded-lg outline-none focus-visible:pf-focus-outline max-md:min-h-11 xl:mr-5";
/** 44 px icon button from 768 to 1279; on phones «≡ Menú» (board-phone-menu.tsx `PHONE_HEADER_BUTTON`). */
const MENU_BUTTON = cn(
  "inline-grid size-11 shrink-0 place-items-center rounded-lg border border-border bg-card/40 text-muted-foreground outline-none hover:text-foreground focus-visible:pf-focus-outline xl:hidden",
  "max-md:inline-flex max-md:w-auto max-md:gap-2 max-md:rounded-xl max-md:border-transparent max-md:bg-transparent max-md:px-3 max-md:text-sm max-md:font-medium max-md:text-foreground max-md:hover:bg-foreground/5",
);
const NAV_ITEM = cn(
  "group/nav inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3.5 text-[15px] leading-none font-medium whitespace-nowrap text-muted-foreground outline-none",
  "hover:bg-foreground/5 hover:text-foreground focus-visible:pf-focus-outline",
  "aria-[current]:bg-foreground/6 aria-[current]:font-semibold aria-[current]:text-foreground aria-expanded:text-foreground",
);
const PANEL = cn(
  "absolute top-[calc(100%+12px)] z-50 grid gap-0.5 rounded-2xl border border-border bg-popover/97 p-1.5 backdrop-blur-[14px]",
  "shadow-[0_24px_48px_-28px_rgb(0_0_0/0.55)] [&[hidden]]:hidden",
);
const PANEL_OPTION = "grid gap-0.5 rounded-[10px] px-3 py-2.5 outline-none hover:bg-foreground/5 focus-visible:bg-foreground/5 focus-visible:pf-focus-outline";
const OPTION_TITLE = "text-[15px] font-semibold text-foreground";
const MOBILE_PANEL = cn(
  "absolute top-[calc(100%+8px)] right-5 left-5 z-50 sm:right-8 sm:left-8 grid max-h-[calc(100dvh-96px)] gap-2.5 overflow-y-auto overscroll-contain rounded-[18px] border border-border bg-background/97 p-3",
  "shadow-[0_24px_48px_-28px_rgb(0_0_0/0.55)] backdrop-blur-[14px] xl:hidden [&[hidden]]:hidden",
);
const MOBILE_GROUP = "mx-1 mt-2.5 mb-0.5 text-xs leading-none font-semibold text-muted-foreground";
const MOBILE_OPTION = cn(
  "flex min-h-16 items-center gap-3 rounded-2xl border border-border bg-card/70 p-3.5 outline-none focus-visible:pf-focus-outline",
  "aria-[current]:border-[rgb(150_132_200/0.7)] aria-[current]:bg-[rgb(150_132_200/0.08)]",
);
const GHOST_BUTTON = "inline-flex min-h-12 w-full items-center justify-center rounded-xl border border-border bg-card px-6 text-[15px] font-semibold text-foreground outline-none focus-visible:pf-focus-outline";
const ACCOUNT_ROW = "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-[15px] font-medium text-foreground outline-none hover:bg-foreground/5 focus-visible:pf-focus-outline disabled:opacity-50 [&_svg]:size-[18px] [&_svg]:text-muted-foreground";
const MENU = "w-72 max-w-[calc(100vw-1.5rem)]";
const ITEM = "min-h-10 whitespace-nowrap";

function Chevron() {
  return <ChevronDownIcon aria-hidden="true" className="size-3.5 transition-transform group-aria-expanded/nav:rotate-180 motion-reduce:transition-none" />;
}

function MobileOption({ href, title, description, current, internal }: { href: string; title: string; description?: string; current?: "page" | "true"; internal?: boolean }) {
  const body = <>
    <span className="grid min-w-0 gap-0.5">
      <b className="text-[17px] font-[650] tracking-[-0.015em] text-foreground">{title}</b>
      {description && <small className="text-sm leading-[1.4] text-muted-foreground">{description}</small>}
    </span>
    <span aria-hidden="true" className="ml-auto flex-none font-bold text-primary-text">›</span>
  </>;
  return internal
    ? <Link href={href} aria-current={current} className={MOBILE_OPTION}>{body}</Link>
    : <a href={href} aria-current={current} className={MOBILE_OPTION}>{body}</a>;
}

/** The current page (path + query) as the candidate login's return path; read on the client when the links show. */
function currentPath() {
  return typeof window === "undefined" ? null : `${window.location.pathname}${window.location.search}`;
}

/** The site's «Ingresar» options; the candidate one brings the person back here (validated by `safeReturnTo`). */
function signInLinks(visible: boolean) {
  const next = visible ? currentPath() : null;
  return BOARD_NAV.signIn.map(link => link.label === "Candidato" ? { ...link, href: candidateAuthHref("login", next) } : link);
}

/** The control keeps its width while the session resolves (no shift when it lands). */
function SessionPlaceholder({ className }: { className?: string }) {
  return <div aria-busy="true" className={cn("flex items-center", className)}>
    <Skeleton aria-hidden="true" className="h-10 w-24 rounded-xl" />
    <span role="status" className="sr-only">Cargando tu sesión</span>
  </div>;
}

type AccountRole = "candidate" | "recruiter";
type MenuLink = { title: string; href: string; icon: React.ReactNode };
const ACCOUNT_LINKS: Record<AccountRole, MenuLink[]> = {
  candidate: [
    { title: "Mi panel", href: CANDIDATE_HOME, icon: <IconLayoutDashboard aria-hidden="true" /> },
    { title: "Mis postulaciones", href: "/candidato/postulaciones", icon: <IconBriefcase aria-hidden="true" /> },
    { title: "Guardadas", href: "/candidato/guardadas", icon: <IconBookmark aria-hidden="true" /> },
    { title: "Mi perfil", href: "/candidato/perfil", icon: <IconUserCircle aria-hidden="true" /> },
    { title: "Mis CV", href: "/candidato/cvs", icon: <IconFileCv aria-hidden="true" /> },
  ],
  recruiter: [
    { title: "Mi panel", href: panelPathForRole("recruiter"), icon: <IconLayoutDashboard aria-hidden="true" /> },
    { title: "Vacantes de mi empresa", href: "/empresa/vacantes", icon: <IconBriefcase aria-hidden="true" /> },
    { title: "Publicar vacante", href: "/empresa/vacantes/nueva", icon: <IconPlus aria-hidden="true" /> },
  ],
};
/** L11 «Menú cuenta: Sí, agregarla»: each role's own settings, before the logout. */
const SETTINGS_LINK: Record<AccountRole, string> = { candidate: "/candidato/configuracion", recruiter: "/empresa/configuracion" };
const LOGOUT_TARGET = { candidate: "/api/auth/cognito/logout?to=candidato", recruiter: "/api/auth/cognito/logout" } as const;

function initialsOf(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part.charAt(0).toUpperCase()).join("");
}

type BoardSession = ReturnType<typeof useBoardSession>;

/** Who is looking, and one logout at a time for both the desktop menu and the phone menu (same contract as the candidate nav). */
function useBoardSession() {
  const viewer = useCandidateViewer();
  const { result } = useIdentity();
  const user = result?.ok ? result.data.user : null;
  const name = user?.full_name?.trim() || "Mi cuenta";
  const statusId = React.useId();
  const [pending, setPending] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const lock = React.useRef(false);
  async function logout() {
    if (lock.current) return;
    lock.current = true; setPending(true); setFailed(false);
    // The layout-only role hint leaves with the session (features/identity/role-hint.ts).
    clearRoleHint();
    try { await signOutWithAudit(viewer === "recruiter" ? LOGOUT_TARGET.recruiter : LOGOUT_TARGET.candidate); }
    catch {
      setFailed(true);
      notifyActionResult({ key: "board-logout", type: "error", title: "No pudimos cerrar la sesión", description: "Tu sesión puede seguir activa. Vuelve a intentarlo desde el menú.", reference: { at: new Date().toISOString() } });
    } finally { lock.current = false; setPending(false); }
  }
  return { viewer, name, email: user?.email ?? null, initials: initialsOf(name), statusId, pending, failed, logout: () => void logout() };
}

function LogoutItem({ session }: { session: BoardSession }) {
  return <DropdownMenuItem className={ITEM} disabled={session.pending} aria-busy={session.pending || undefined} aria-describedby={session.failed ? session.statusId : undefined} onClick={session.logout}>
    {session.pending ? <Spinner aria-hidden="true" /> : <IconLogout aria-hidden="true" />}Cerrar sesión
  </DropdownMenuItem>;
}

/** «Ingresar ▾»'s place for a signed-in person: their account menu; without a role yet, «Tu cuenta ▾» to finish it. */
function AccountMenu({ session }: { session: BoardSession }) {
  const role = session.viewer === "candidate" || session.viewer === "recruiter" ? session.viewer : null;
  const describedBy = session.failed ? session.statusId : undefined;
  return <DropdownMenu>
    {role
      ? <DropdownMenuTrigger render={<button type="button" aria-label={`Cuenta de ${session.name}`} aria-describedby={describedBy} className={cn(NAV_ITEM, "max-w-full pr-3 pl-1.5")} />}>
        <Avatar className="size-8"><AvatarFallback className="bg-secondary text-xs font-semibold text-foreground">{session.initials}</AvatarFallback></Avatar>
        <span aria-hidden="true" className="max-w-24 truncate">{session.name.split(/\s+/)[0]}</span>
        <Chevron />
      </DropdownMenuTrigger>
      : <DropdownMenuTrigger render={<button type="button" aria-describedby={describedBy} className={NAV_ITEM} />}>Tu cuenta<Chevron /></DropdownMenuTrigger>}
    <DropdownMenuContent align="end" sideOffset={12} className={MENU}>
      {role && <>
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center gap-3 px-2 py-2 text-left font-normal">
            <Avatar className="size-10"><AvatarFallback className="bg-secondary text-sm font-semibold text-foreground">{session.initials}</AvatarFallback></Avatar>
            <span className="grid min-w-0 gap-0.5">
              <span className="truncate text-sm font-semibold text-foreground">{session.name}</span>
              {session.email && <span className="truncate text-xs text-muted-foreground">{session.email}</span>}
            </span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          {ACCOUNT_LINKS[role].map(item => <DropdownMenuItem key={item.title} className={ITEM} render={<Link href={item.href} />}>{item.icon}{item.title}</DropdownMenuItem>)}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
      </>}
      <DropdownMenuGroup>
        {role
          ? <DropdownMenuItem className={ITEM} render={<Link href={SETTINGS_LINK[role]} />}><IconSettings aria-hidden="true" />Configuración</DropdownMenuItem>
          : <DropdownMenuItem className={ITEM} render={<Link href={candidateAuthHref("ingresar", currentPath())} />}><IconUserCircle aria-hidden="true" />Completa tu cuenta</DropdownMenuItem>}
        <LogoutItem session={session} />
      </DropdownMenuGroup>
    </DropdownMenuContent>
  </DropdownMenu>;
}

/** The phone menu's last group, where the site has «Ingresar»: the same two options, or the person's account. */
function MobileSession({ session, open }: { session: BoardSession; open: boolean }) {
  if (session.viewer === "loading") return <SessionPlaceholder className="mt-2.5 [&>[data-slot=skeleton]]:h-12 [&>[data-slot=skeleton]]:w-full" />;
  if (session.viewer === "visitor") return <>
    <p className={MOBILE_GROUP} id="pf-board-m-signin">Ingresar</p>
    <ul aria-labelledby="pf-board-m-signin" className="grid grid-cols-2 gap-2.5">
      {signInLinks(open).map(link => <li key={link.label}><a href={link.href} className={GHOST_BUTTON}>{link.label}</a></li>)}
    </ul>
  </>;
  const role = session.viewer === "candidate" || session.viewer === "recruiter" ? session.viewer : null;
  const links = role
    ? [...ACCOUNT_LINKS[role], { title: "Configuración", href: SETTINGS_LINK[role], icon: <IconSettings aria-hidden="true" /> }]
    : [{ title: "Completa tu cuenta", href: candidateAuthHref("ingresar", open ? currentPath() : null), icon: <IconUserCircle aria-hidden="true" /> }];
  return <>
    <p className={MOBILE_GROUP} id="pf-board-m-account">Tu cuenta</p>
    {role && <div className="flex items-center gap-3 px-1">
      <Avatar className="size-10"><AvatarFallback className="bg-secondary text-sm font-semibold text-foreground">{session.initials}</AvatarFallback></Avatar>
      <span className="grid min-w-0 gap-0.5">
        <span className="truncate text-[15px] font-semibold text-foreground">{session.name}</span>
        {session.email && <span className="truncate text-sm text-muted-foreground">{session.email}</span>}
      </span>
    </div>}
    <ul aria-labelledby="pf-board-m-account" className="grid gap-0.5 rounded-2xl border border-border bg-card/70 p-1.5">
      {links.map(item => <li key={item.title}><Link href={item.href} className={ACCOUNT_ROW}>{item.icon}{item.title}</Link></li>)}
      <li>
        <button type="button" disabled={session.pending} aria-busy={session.pending || undefined} aria-describedby={session.failed ? session.statusId : undefined} onClick={session.logout} className={ACCOUNT_ROW}>
          {session.pending ? <Spinner aria-hidden="true" /> : <IconLogout aria-hidden="true" />}Cerrar sesión
        </button>
      </li>
    </ul>
  </>;
}

/** The phone menu's account part: the same session and links as the desktop menu and S6's panel. */
function phoneMenuAccount(session: BoardSession, open: boolean): PhoneMenuAccount {
  if (session.viewer === "loading") return { kind: "loading" };
  if (session.viewer === "visitor") return { kind: "visitor", signIn: signInLinks(open) };
  const role = session.viewer === "candidate" || session.viewer === "recruiter" ? session.viewer : null;
  const links = role
    ? [...ACCOUNT_LINKS[role], { title: "Configuración", href: SETTINGS_LINK[role], icon: <IconSettings aria-hidden="true" /> }]
    : [{ title: "Completa tu cuenta", href: candidateAuthHref("ingresar", open ? currentPath() : null), icon: <IconUserCircle aria-hidden="true" /> }];
  return {
    kind: "account", name: role ? session.name : "Tu cuenta", detail: role ? (role === "candidate" ? "Cuenta de candidato" : "Cuenta de empresa") : null,
    initials: role ? session.initials : null, links, pending: session.pending, statusId: session.failed ? session.statusId : undefined, onLogout: session.logout,
  };
}
