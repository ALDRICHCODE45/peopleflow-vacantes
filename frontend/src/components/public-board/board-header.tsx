"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ChevronDownIcon } from "lucide-react";
import {
  IconBookmark, IconBriefcase, IconBuilding, IconFileCv, IconLayoutDashboard, IconLogin, IconLogout, IconMoon,
  IconPlus, IconSettings, IconSun, IconUserCircle, IconUserPlus,
} from "@tabler/icons-react";
import { PeopleFlowLogo } from "@/components/brand/logo";
import { ActionStatus } from "@/components/feedback/action-status";
import { notifyActionResult } from "@/components/feedback/notify";
import { applyThemeMode } from "@/components/theme/theme-preferences";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { useCandidateViewer } from "@/components/candidate-dashboard/candidate-viewer";
import { AUTH_PATHS } from "@/components/auth/sign-in/routes";
import { useIdentity } from "@/features/identity/identity-session";
import { CANDIDATE_HOME, panelPathForRole } from "@/features/identity/panel-destination";
import { candidateAuthHref, safeReturnTo } from "@/features/identity/return-to";
import { clearRoleHint } from "@/features/identity/role-hint";
import { signOutWithAudit } from "@/lib/audit/sign-out";
import { MARKETING_SITE_URL } from "@/lib/marketing-site";
import { cn } from "@/lib/utils";

/**
 * «Marca mínima» (design/public-board-chrome/03-marca-minima.html, odd/tasks/public-board-chrome.md S1): the one top bar of
 * the public board. The page belongs to the vacancy, not the viewer: the brand on the left and, on the right, a single
 * control that only depends on the session. No content links, no sidebar, no viewing-mode label. 64 px, 56 px on phones,
 * not sticky (the board's own sticky search stays the only fixed strip).
 */
export function PublicBoardHeader() {
  const viewer = useCandidateViewer();
  // A visitor's brand leads back to the marketing site; a signed-in person (or one still resolving) stays on the board.
  const toSite = viewer === "visitor";
  return <header data-pf-board-header="" className="h-14 shrink-0 border-b border-border bg-background sm:h-16">
    <div className="mx-auto flex h-full w-full max-w-7xl items-center gap-2 pr-2 pl-4 sm:px-4 lg:px-6">
      {toSite
        ? <a href={MARKETING_SITE_URL} aria-label="PeopleFlow, ir al sitio de PeopleFlow" className={BRAND}><PeopleFlowLogo className="h-7 w-auto" /></a>
        : <Link href="/vacantes" aria-label="PeopleFlow, inicio de la bolsa de vacantes" className={BRAND}><PeopleFlowLogo className="h-7 w-auto" /></Link>}
      <div className="ml-auto flex items-center">
        {viewer === "loading" ? <SessionPlaceholder />
          : viewer === "visitor" ? <VisitorMenu />
          : viewer === "candidate" || viewer === "recruiter" ? <AccountMenu role={viewer} />
          : <PendingMenu />}
      </div>
    </div>
  </header>;
}

const BRAND = "mr-auto inline-flex min-h-11 items-center rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
const TRIGGER = "min-h-11 gap-1.5 rounded-2xl sm:min-h-10";
const ITEM = "min-h-10 whitespace-nowrap";
const MENU = "w-72 max-w-[calc(100vw-1.5rem)]";

/** The current page as the return path; only the safe validator decides whether it travels. */
function useReturnPath() {
  const pathname = usePathname();
  const search = useSearchParams()?.toString();
  return `${pathname ?? "/vacantes"}${search ? `?${search}` : ""}`;
}

function signUpHref(next: string) {
  const safe = safeReturnTo(next);
  return `${AUTH_PATHS.candidate.signUp}${safe ? `?next=${encodeURIComponent(safe)}` : ""}`;
}

/** The control keeps its width while the session resolves (no shift when it lands). */
function SessionPlaceholder() {
  return <div aria-busy="true" className="flex items-center">
    <Skeleton aria-hidden="true" className="h-10 w-28 rounded-2xl" />
    <span role="status" className="sr-only">Cargando tu sesión</span>
  </div>;
}

/** Light/dark as a menu row: the label names the theme it switches to. Rendered only while the menu is open (client). */
function ThemeItem() {
  const [dark, setDark] = React.useState(() => typeof document !== "undefined" && document.documentElement.classList.contains("dark"));
  return <DropdownMenuItem className={ITEM} closeOnClick={false} onClick={() => { const next = !dark; applyThemeMode(next ? "dark" : "light"); setDark(next); }}>
    {dark ? <IconSun aria-hidden="true" /> : <IconMoon aria-hidden="true" />}{dark ? "Tema claro" : "Tema oscuro"}
  </DropdownMenuItem>;
}

function VisitorMenu() {
  const next = useReturnPath();
  return <DropdownMenu>
    <DropdownMenuTrigger render={<Button type="button" variant="outline" className={cn(TRIGGER, "pr-3 pl-4")} />}>
      Ingresar<ChevronDownIcon aria-hidden="true" className="size-4 text-muted-foreground" />
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" sideOffset={8} className={MENU}>
      <DropdownMenuGroup>
        <DropdownMenuItem className={ITEM} render={<Link href={candidateAuthHref("login", next)} />}><IconLogin aria-hidden="true" />Ingresar</DropdownMenuItem>
        <DropdownMenuItem className={ITEM} render={<Link href={signUpHref(next)} />}><IconUserPlus aria-hidden="true" />Crear cuenta</DropdownMenuItem>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuItem className="min-h-12 items-start" render={<a href={MARKETING_SITE_URL} />}>
          <IconBuilding aria-hidden="true" className="mt-0.5" />
          <span className="grid gap-0.5">Para empresas<span className="text-xs text-muted-foreground">Publica vacantes y sigue tus procesos</span></span>
        </DropdownMenuItem>
        <ThemeItem />
      </DropdownMenuGroup>
    </DropdownMenuContent>
  </DropdownMenu>;
}

type MenuLink = { title: string; href: string; icon: React.ReactNode };
const ACCOUNT_LINKS: Record<"candidate" | "recruiter", MenuLink[]> = {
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
/** L11 «Menú cuenta: Sí, agregarla»: each role's own settings, next to the theme and the logout. */
const SETTINGS_LINK: Record<"candidate" | "recruiter", string> = { candidate: "/candidato/configuracion", recruiter: "/empresa/configuracion" };
const LOGOUT_TARGET = { candidate: "/api/auth/cognito/logout?to=candidato", recruiter: "/api/auth/cognito/logout" } as const;

function initialsOf(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part.charAt(0).toUpperCase()).join("");
}

/** One logout at a time; a failure keeps the session visible and says so (same contract as the candidate nav). */
function useLogout(target: string) {
  const [pending, setPending] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const lock = React.useRef(false);
  async function logout() {
    if (lock.current) return;
    lock.current = true; setPending(true); setFailed(false);
    // The layout-only role hint leaves with the session (features/identity/role-hint.ts).
    clearRoleHint();
    try { await signOutWithAudit(target); }
    catch {
      setFailed(true);
      notifyActionResult({ key: "board-logout", type: "error", title: "No pudimos cerrar la sesión", description: "Tu sesión puede seguir activa. Vuelve a intentarlo desde el menú.", reference: { at: new Date().toISOString() } });
    } finally { lock.current = false; setPending(false); }
  }
  return { pending, failed, logout };
}

function LogoutItem({ pending, onLogout, statusId }: { pending: boolean; onLogout: () => void; statusId?: string }) {
  return <DropdownMenuItem className={ITEM} disabled={pending} aria-busy={pending || undefined} aria-describedby={statusId} onClick={onLogout}>
    {pending ? <Spinner aria-hidden="true" /> : <IconLogout aria-hidden="true" />}Cerrar sesión
  </DropdownMenuItem>;
}

function AccountMenu({ role }: { role: "candidate" | "recruiter" }) {
  const { result } = useIdentity();
  const user = result?.ok ? result.data.user : null;
  const name = user?.full_name?.trim() || "Mi cuenta";
  const initials = initialsOf(name);
  const statusId = React.useId();
  const { pending, failed, logout } = useLogout(LOGOUT_TARGET[role]);
  return <>
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button type="button" variant="ghost" aria-label={`Cuenta de ${name}`} aria-describedby={failed ? statusId : undefined} className={cn(TRIGGER, "pr-2 pl-1")} />}>
        <Avatar className="size-8"><AvatarFallback className="bg-secondary text-xs font-semibold text-foreground">{initials}</AvatarFallback></Avatar>
        {/* The first name joins the avatar from `sm`; phones keep avatar + chevron (artboard 390). */}
        <span aria-hidden="true" className="max-w-32 truncate max-sm:hidden">{name.split(/\s+/)[0]}</span>
        <ChevronDownIcon aria-hidden="true" className="size-4 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className={MENU}>
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center gap-3 px-2 py-2 text-left font-normal">
            <Avatar className="size-10"><AvatarFallback className="bg-secondary text-sm font-semibold text-foreground">{initials}</AvatarFallback></Avatar>
            <span className="grid min-w-0 gap-0.5">
              <span className="truncate text-sm font-semibold text-foreground">{name}</span>
              {user?.email && <span className="truncate text-xs text-muted-foreground">{user.email}</span>}
            </span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          {ACCOUNT_LINKS[role].map(item => <DropdownMenuItem key={item.title} className={ITEM} render={<Link href={item.href} />}>{item.icon}{item.title}</DropdownMenuItem>)}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem className={ITEM} render={<Link href={SETTINGS_LINK[role]} />}><IconSettings aria-hidden="true" />Configuración</DropdownMenuItem>
          <ThemeItem />
          <LogoutItem pending={pending} onLogout={() => void logout()} statusId={failed ? statusId : undefined} />
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
    {failed && <div className="sr-only"><ActionStatus id={statusId} tone="error" text="No se cerró la sesión. Intenta nuevamente desde el menú." /></div>}
  </>;
}

/** Signed in without an account role yet: finish the account (keeping this page), or leave. */
function PendingMenu() {
  const next = useReturnPath();
  const statusId = React.useId();
  const { pending, failed, logout } = useLogout(LOGOUT_TARGET.candidate);
  return <>
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button type="button" variant="outline" aria-describedby={failed ? statusId : undefined} className={cn(TRIGGER, "pr-3 pl-4")} />}>
        Tu cuenta<ChevronDownIcon aria-hidden="true" className="size-4 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className={MENU}>
        <DropdownMenuGroup>
          <DropdownMenuItem className={ITEM} render={<Link href={candidateAuthHref("ingresar", next)} />}><IconUserCircle aria-hidden="true" />Completa tu cuenta</DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <ThemeItem />
          <LogoutItem pending={pending} onLogout={() => void logout()} statusId={failed ? statusId : undefined} />
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
    {failed && <div className="sr-only"><ActionStatus id={statusId} tone="error" text="No se cerró la sesión. Intenta nuevamente desde el menú." /></div>}
  </>;
}
