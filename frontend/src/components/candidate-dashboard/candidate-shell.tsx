"use client"

import * as React from "react"
import { usePathname } from "next/navigation"

import { dashboardInsetClassName, dashboardProviderClassName } from "@/components/dashboard-frame/frame-classes"

import { SidebarInset, SidebarProvider } from "@/components/company-dashboard/ui/sidebar"
import { CandidateScrollArea } from "./candidate-scroll-area"
import { CandidateSidebar } from "./candidate-sidebar"
import candidateTheme from "./candidate-theme.module.css"

/**
 * The public board (`/vacantes`, `/vacantes/[id]`, `/vacantes/[id]/postular`) and its «vacante no encontrada» page (where the
 * middleware rewrites a malformed id) are not part of the candidate's space.
 */
export function isPublicBoardPath(pathname: string | null): boolean {
  return pathname === "/vacantes" || pathname === "/vacante-no-encontrada" || !!pathname?.startsWith("/vacantes/")
}

function PublicBoardFrame({ children }: Readonly<{ children: React.ReactNode }>) {
  return <div data-pf-public-board="" className={`${candidateTheme.root} flex min-h-dvh flex-col bg-background`}>{children}</div>
}

/** The `(candidato)` route group's own frame. The group layout reads nothing from the request, so the public board's HTML is
    the same for every viewer and can be cached at the CDN (odd/tasks/public-board-chrome.md S7): the board gets its plain
    frame here; every other route of the group lives under /candidato/*, whose layout mounts CandidateShell with the
    server-read `sidebar_state`. */
export function CandidateGroupFrame({ children }: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname()
  if (isPublicBoardPath(pathname)) return <PublicBoardFrame>{children}</PublicBoardFrame>
  return <>{children}</>
}

/** Shared candidate frame, mounted once by the /candidato/* layout: the
    provider owns the icon rail, mobile drawer, shortcut and `defaultOpen`.
    The public board renders without it: one top bar for everyone and no sidebar
    (odd/tasks/public-board-chrome.md S1); its layout mounts the board header. */
export function CandidateShell({ children, defaultOpen = true }: Readonly<{ children: React.ReactNode; defaultOpen?: boolean }>) {
  const pathname = usePathname()
  if (isPublicBoardPath(pathname)) return <PublicBoardFrame>{children}</PublicBoardFrame>
  return (
    <SidebarProvider
      defaultOpen={defaultOpen}
      className={`${candidateTheme.root} ${dashboardProviderClassName}`}
      style={{ "--sidebar-width": "calc(var(--spacing) * 72)", "--header-height": "calc(var(--spacing) * 12)" } as React.CSSProperties}
    >
      <CandidateSidebar variant="inset" collapsible="icon" />
      {/* The inset keeps the className shared with the company frame; the candidate-only
          viewport-tall card comes from the scroll area's fixed md height inside it. */}
      <SidebarInset className={dashboardInsetClassName}>
        <CandidateScrollArea>{children}</CandidateScrollArea>
      </SidebarInset>
    </SidebarProvider>
  )
}
