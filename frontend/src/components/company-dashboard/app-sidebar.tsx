"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import * as React from "react"

import { Count } from "@/components/motion/count"
import { Pending } from "@/components/motion/pending"
import { PeopleFlowSidebarLogo } from "@/components/brand/logo"
import { ActionStatus } from "@/components/feedback/action-status"
import { notifyActionResult } from "@/components/feedback/notify"
import { signOutWithAudit } from "@/lib/audit/sign-out"
import { useInboxCount } from "@/features/inbox/use-inbox-count"
import { SoonNotice } from "@/features/interviews/ui/soon-notice"
import { useIdentity } from "@/features/identity/identity-session"
import { useCompanyMembership } from "@/features/employer-company/use-company-membership"
import { useCompanyMembershipState } from "@/features/employer-company/company-membership-context"
import { STAKEHOLDER_HOME, STAKEHOLDER_VACANCIES, isInvitationRoute } from "@/features/identity/stakeholder-routes"
import { NavUser } from "./nav-user"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "./ui/sidebar"
import {
  IconBuilding,
  IconBriefcase,
  IconCalendar,
  IconChartBar,
  IconCirclePlusFilled,
  IconInbox,
  IconLayoutDashboard,
  IconRoute,
  IconSettings,
  IconShieldCheck,
  IconUsers,
  IconUsersGroup,
  IconWorld,
} from "@tabler/icons-react"

type NavItem = {
  title: string
  url: string
  icon: React.ReactNode
  /** Extra routes that keep this entry lit besides `url` and what is nested below it. */
  alsoActiveOn?: (pathname: string) => boolean
}

/** What depends on the recruiter; its number is the only one in the menu. */
const INBOX_ITEM: NavItem = {
  title: "Bandeja",
  url: "/empresa/bandeja",
  icon: <IconInbox />,
}

const CALENDAR_ITEM: NavItem = {
  title: "Calendario",
  url: "/empresa/calendario",
  icon: <IconCalendar />,
}

/** Recruiting navigation: every visible destination has an implemented page. */
const data = {
  navPrincipal: [
    {
      title: "Dashboard",
      url: "/empresa/dashboard",
      icon: <IconLayoutDashboard />,
    },
    INBOX_ITEM,
    CALENDAR_ITEM,
    {
      title: "Vacantes",
      url: "/empresa/vacantes",
      icon: <IconBriefcase />,
    },
    {
      title: "Base de talento",
      url: "/empresa/talento",
      icon: <IconUsers />,
    },
  ],
  navOrganization: [
    {
      title: "Equipo",
      url: "/empresa/equipo",
      icon: <IconUsersGroup />,
    },
    {
      title: "Clientes",
      url: "/empresa/clientes",
      icon: <IconBuilding />,
    },
    {
      title: "Plantillas",
      url: "/empresa/plantillas",
      icon: <IconRoute />,
    },
    {
      title: "Sitio de empleo",
      url: "/empresa/sitio",
      icon: <IconWorld />,
    },
    {
      title: "Configuración",
      url: "/empresa/configuracion",
      icon: <IconSettings />,
    },
  ],
}

/** Owner-only destination: shown only once the membership says `owner` (the API enforces it too). */
const AUDIT_ITEM: NavItem = {
  title: "Auditoría",
  url: "/empresa/auditoria",
  icon: <IconShieldCheck />,
}

/** Company metrics (stakeholder-metrics-v1 §1.2): owner and stakeholder only, never recruiters (D2). */
const METRICS_ITEM: NavItem = {
  title: "Métricas",
  url: STAKEHOLDER_HOME,
  icon: <IconChartBar />,
}

/**
 * S12: the stakeholder's read-only vacancy list. It also stays lit on the Documentos tab of a vacancy (`/empresa/vacantes/:id/…`),
 * the only vacancy route a stakeholder can open. Owners and recruiters never see this entry; they keep the portfolio above.
 */
const STAKEHOLDER_VACANCIES_ITEM: NavItem = {
  title: "Vacantes",
  url: STAKEHOLDER_VACANCIES,
  icon: <IconBriefcase />,
  alsoActiveOn: (pathname) => pathname.startsWith("/empresa/vacantes/"),
}

/**
 * A destination is active on its own route and on any route nested below it, so
 * `/empresa/vacantes/borradores/nuevo` and `/empresa/vacantes/:id/pipeline`
 * keep `Vacantes` lit. Unknown pathnames stay inactive.
 */
function isActiveDestination(url: string, pathname: string | null): boolean {
  if (!pathname) return false
  return pathname === url || pathname.startsWith(`${url}/`)
}

function NavLink({
  item,
  pathname,
  count,
}: {
  item: NavItem
  pathname: string | null
  count?: number | null
}) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        tooltip={item.title}
        isActive={isActiveDestination(item.url, pathname) || (!!pathname && !!item.alsoActiveOn?.(pathname))}
        render={<Link href={item.url} />}
      >
        {item.icon}
        <span className="group-data-[collapsible=icon]:sr-only">{item.title}{!!count && <span className="sr-only">, {count} por hacer</span>}<Pending /></span>
      </SidebarMenuButton>
      {!!count && <>
        <SidebarMenuBadge aria-hidden="true" className="top-2.5! right-2 rounded-full bg-primary text-primary-foreground peer-hover/menu-button:text-primary-foreground peer-data-active/menu-button:text-primary-foreground"><Count value={count}>{count > 99 ? "99+" : count}</Count></SidebarMenuBadge>
        <span aria-hidden="true" className="pointer-events-none absolute top-1 right-1 hidden size-2 rounded-full bg-primary group-data-[collapsible=icon]:block" />
      </>}
    </SidebarMenuItem>
  )
}

function NavGroup({
  label,
  items,
  pathname,
}: {
  label: string
  items: NavItem[]
  pathname: string | null
}) {
  return (
    <SidebarGroup>
      <SidebarGroupLabel>{label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {items.map((item) => (
            <NavLink key={item.title} item={item} pathname={pathname} />
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}

const ACCOUNT_MENU = [
  { title: "Configuración", href: "/empresa/configuracion", icon: <IconSettings /> },
  { title: "Equipo", href: "/empresa/equipo", icon: <IconUsersGroup /> },
  { title: "Sitio de empleo", href: "/empresa/sitio", icon: <IconWorld /> },
] as const

/**
 * Audit M2 (design/ui-audit/README.md #7): until identity and the membership are known, the navigation is not painted
 * (an owner's «Métricas» and «Auditoría» used to appear after it, pushing nothing but growing the list). These rows
 * reserve its shape with the real row components, so each skeleton is exactly as tall as the row that replaces it:
 * «Nueva vacante» and four principal rows, then the owner's six organization rows, the longest list. A recruiter's
 * list is shorter: its spare skeleton rows at the end just go, and nothing above them moves.
 */
const SKELETON_WIDTHS = { principal: ["w-28", "w-20", "w-16", "w-16", "w-24"], organization: ["w-16", "w-16", "w-24", "w-24", "w-16", "w-20"] } as const

function SkeletonRow({ width }: { width: string }) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton render={<div />} className="pointer-events-none hover:bg-transparent">
        <Skeleton className="size-4 shrink-0 rounded-md" />
        <Skeleton className={`h-3.5 ${width} group-data-[collapsible=icon]:hidden`} />
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}

function NavigationSkeleton() {
  return (
    <div data-pf-nav-skeleton="" aria-hidden="true" className="contents">
      <SidebarGroup>
        <SidebarGroupLabel><Skeleton className="h-3 w-16" /></SidebarGroupLabel>
        <SidebarGroupContent className="flex flex-col gap-2">
          <SidebarMenu><SkeletonRow width={SKELETON_WIDTHS.principal[0]} /></SidebarMenu>
          <SidebarMenu>{SKELETON_WIDTHS.principal.slice(1).map((width, index) => <SkeletonRow key={index} width={width} />)}</SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
      <SidebarGroup>
        <SidebarGroupLabel><Skeleton className="h-3 w-24" /></SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarMenu>{SKELETON_WIDTHS.organization.map((width, index) => <SkeletonRow key={index} width={width} />)}</SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    </div>
  )
}

/** The account block's final shape (initials, name, email, company) while the session resolves; no placeholder name. */
function NavUserSkeleton() {
  return (
    <SidebarMenu data-pf-nav-user-skeleton="" aria-hidden="true">
      <SidebarMenuItem>
        <SidebarMenuButton render={<div />} size="lg" className="pointer-events-none h-auto min-h-12 hover:bg-transparent">
          <Skeleton className="size-8 shrink-0 rounded-lg" />
          {/* One line box per text line of NavUser (text-sm, then two text-xs, all leading-tight), so the heights match. */}
          <div className="grid flex-1 text-sm leading-tight group-data-[collapsible=icon]:hidden">
            <span className="flex items-center"><span className="invisible">&nbsp;</span><Skeleton className="h-3 w-28" /></span>
            <span className="flex items-center text-xs"><span className="invisible">&nbsp;</span><Skeleton className="h-2.5 w-36" /></span>
            <span className="flex items-center text-xs"><span className="invisible">&nbsp;</span><Skeleton className="h-2.5 w-20" /></span>
          </div>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const pathname = usePathname()
  const { status, result } = useIdentity()
  const user = result?.ok ? result.data.user : null
  const employer = result?.ok && result.data.role === "recruiter"
  const membership = useCompanyMembership(employer ? user?.id ?? null : null)
  const shared = useCompanyMembershipState()
  const stakeholder = membership?.role === "stakeholder"
  // Inside the employer frame the membership is known before the recruiting entries show, so a stakeholder never
  // sees them flash; someone opening an invitation is not a member of that company yet and gets no employer navigation.
  const membershipPending = shared !== null && employer && shared.userId !== null && shared.state === null
  // Identity still resolving: who is looking (and so which destinations exist) is not known yet (audit M2).
  const identityPending = status === "loading"
  const sessionPending = identityPending || membershipPending
  const showNavigation = (!result?.ok || employer) && !sessionPending && !(isInvitationRoute(pathname) && !stakeholder)
  const { todo: pending, next: nextInterview } = useInboxCount(Boolean(employer && showNavigation && !stakeholder && membership))
  const account = {
    name: user?.full_name ?? "Mi cuenta",
    email: user?.email ?? "",
    role: membership ? (membership.role === "owner" ? "Dueño" : stakeholder ? "Stakeholder" : "Reclutador") : result?.ok && result.data.role === "candidate" ? "Candidato" : "Empresa",
    company: membership?.company.name ?? "",
  }
  const organization = [...data.navOrganization, ...(membership?.role === "owner" && membership.canViewMetrics === true ? [METRICS_ITEM] : []), ...(membership?.role === "owner" ? [AUDIT_ITEM] : [])]
  const { state, isMobile } = useSidebar()
  const [logoutPending, setLogoutPending] = React.useState(false)
  const [logoutFailed, setLogoutFailed] = React.useState(false)
  const logoutLock = React.useRef(false)
  const logoutStatusId = React.useId()

  // Records the session end, then NextAuth signOut, then the Cognito logout. A second click
  // is ignored while one is running; a failure is announced without exposing the exception.
  function logout() {
    if (logoutLock.current) return
    logoutLock.current = true
    setLogoutPending(true)
    setLogoutFailed(false)
    signOutWithAudit("/api/auth/cognito/logout")
      .catch(() => {
        setLogoutFailed(true)
        notifyActionResult({ key: "employer-logout", type: "error", title: "No pudimos cerrar la sesión", description: "Tu sesión puede seguir activa. Vuelve a intentarlo desde el menú.", reference: { at: new Date().toISOString() } })
      })
      .finally(() => {
        logoutLock.current = false
        setLogoutPending(false)
      })
  }

  return (
    <>
    <Sidebar collapsible="offcanvas" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              className="data-[slot=sidebar-menu-button]:p-1.5! group-data-[collapsible=icon]:data-[slot=sidebar-menu-button]:p-0!"
              render={<Link href={stakeholder ? STAKEHOLDER_HOME : "/empresa/dashboard"} aria-label="PeopleFlow" />}
            >
              <PeopleFlowSidebarLogo collapsed={state === "collapsed" && !isMobile && props.collapsible === "icon"} />
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent aria-busy={sessionPending && !isInvitationRoute(pathname) ? true : undefined}>
        {sessionPending && !isInvitationRoute(pathname) && <NavigationSkeleton />}
        {showNavigation && stakeholder && <NavGroup label={account.company} items={[METRICS_ITEM, STAKEHOLDER_VACANCIES_ITEM]} pathname={pathname} />}
        {showNavigation && !stakeholder && <>
        <SidebarGroup>
          <SidebarGroupLabel>Principal</SidebarGroupLabel>
          <SidebarGroupContent className="flex flex-col gap-2">
            <SidebarMenu>
              <SidebarMenuItem>
                {/*
                  Progressive enhancement: the primary action is a native GET
                  form, so the browser alone opens the canonical draft editor
                  at `/empresa/vacantes/borradores/nuevo` for a new vacancy.
                  The control therefore stays a button instead of becoming an
                  anchor, and this sidebar needs no router, click handler or
                  client navigation runtime for the action itself.
                  `SidebarMenuButton` declares no button type of its own, so the
                  submit role is explicit here.
                */}
                <form action="/empresa/vacantes/borradores/nuevo" method="get">
                  <SidebarMenuButton
                    type="submit"
                    tooltip="Nueva vacante"
                    className="min-w-8 border border-border bg-background font-medium duration-200 ease-linear [&_svg]:text-primary-text"
                  >
                    <IconCirclePlusFilled />
                    <span className="group-data-[collapsible=icon]:sr-only">Nueva vacante</span>
                  </SidebarMenuButton>
                </form>
              </SidebarMenuItem>
            </SidebarMenu>
            <SidebarMenu>
              {data.navPrincipal.filter((item) => item.url !== "/empresa/talento" || membership?.canViewTalentBase !== false).map((item) => (
                <NavLink key={item.title} item={item} pathname={pathname} count={item === INBOX_ITEM ? pending : null} />
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <NavGroup
          label="Organización"
          items={organization}
          pathname={pathname}
        />
        </>}
      </SidebarContent>
      <SidebarFooter>
        {sessionPending ? <NavUserSkeleton /> : stakeholder ? (
          // «Mi cuenta» for the stakeholder: its account menu holds only «Cerrar sesión» (F8).
          <NavUser
            user={account}
            menuItems={[]}
            showAssignmentHistory={false}
            onLogout={logout}
            logoutPending={logoutPending}
            logoutStatusId={logoutFailed ? logoutStatusId : undefined}
          />
        ) : (
        <NavUser
          user={account}
          secondaryText={account.email}
          showCompany
          menuItems={ACCOUNT_MENU}
          onLogout={logout}
          logoutPending={logoutPending}
          logoutStatusId={logoutFailed ? logoutStatusId : undefined}
        />
        )}
        {logoutFailed && <ActionStatus id={logoutStatusId} tone="error" text="No se cerró la sesión. Intenta nuevamente desde el menú." />}
      </SidebarFooter>
    </Sidebar>
    <SoonNotice next={nextInterview} />
    </>
  )
}
