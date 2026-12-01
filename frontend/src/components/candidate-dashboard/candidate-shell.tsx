import * as React from "react"

import { dashboardInsetClassName, dashboardProviderClassName } from "@/components/dashboard-frame/frame-classes"

import { SidebarInset, SidebarProvider } from "@/components/company-dashboard/ui/sidebar"
import { CandidateScrollArea } from "./candidate-scroll-area"
import { CandidateSidebar } from "./candidate-sidebar"
import candidateTheme from "./candidate-theme.module.css"

/** Shared candidate frame, mounted once by the candidate route-group layout: the
    provider owns the icon rail, mobile drawer, shortcut and `defaultOpen`. */
export function CandidateShell({ children, defaultOpen = true }: Readonly<{ children: React.ReactNode; defaultOpen?: boolean }>) {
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
