import Link from "next/link"
import { ArrowLeftIcon } from "lucide-react"

import { CandidateMobileLogin } from "./candidate-visitor"
import { CandidateNotificationBell } from "@/features/notifications/ui/candidate-notification-bell"
import { ThemeToggle } from "@/components/theme/theme-toggle"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/company-dashboard/ui/sidebar"

/** Linked ancestor rendered as a breadcrumb before the current candidate label. */
export type CandidateHeaderParent = { label: string; href: string }

/** Shared candidate route header: the shell controls every candidate route needs
    plus an optional linked parent crumb; ThemeToggle owns no persisted state. */
export function CandidateHeader({ title = "Dashboard", parent, heading = true }: { title?: string; parent?: CandidateHeaderParent; heading?: boolean }) {
  return (
    // From md the bar is pinned to the top of the shell's card (its containing block is the
    // positioned inset, not the scroll area), so it never scrolls with the content.
    <header className="flex h-(--header-height) shrink-0 md:absolute md:inset-x-0 md:top-0 md:z-10 md:rounded-t-3xl md:bg-background items-center gap-2 border-b transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-(--header-height)">
      <div className="flex w-full items-center gap-1 px-4 lg:gap-2 lg:px-6">
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="mx-2 h-4 data-vertical:self-auto" />
        {heading ? <>
          {parent ? <nav aria-label="Ruta de navegación" className="flex min-w-0 items-center gap-2">
            <Link href={parent.href} className="truncate rounded-sm text-sm text-muted-foreground outline-hidden transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
              {parent.label}
            </Link>
            <span aria-hidden="true" className="text-muted-foreground">/</span>
          </nav> : null}
          <h1 aria-current={parent ? "page" : undefined} className="min-w-0 truncate text-base font-medium">{title}</h1>
        </> : <nav aria-label="Ruta de navegación" className="flex min-w-0 items-center gap-2">
          {/* Phones show only a back link to the parent; the current crumb stays announced. */}
          {parent && <>
            <Link href={parent.href} className="inline-flex min-h-10 min-w-0 items-center gap-1.5 rounded-sm text-sm text-muted-foreground outline-hidden transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 max-sm:font-medium max-sm:text-foreground"><ArrowLeftIcon aria-hidden="true" className="size-4 shrink-0 sm:hidden" /><span className="truncate">{parent.label}</span></Link>
            <span aria-hidden="true" className="shrink-0 text-muted-foreground max-sm:hidden">/</span>
          </>}
          <span aria-current="page" className={parent ? "min-w-0 truncate text-base font-medium max-sm:sr-only" : "min-w-0 truncate text-base font-medium"}>{title}</span>
        </nav>}
        <div className="ml-auto flex items-center gap-2">
          <CandidateMobileLogin />
          {/* Design 04: the candidate bell sits right before the theme control, as in the company header. */}
          <CandidateNotificationBell />
          <ThemeToggle />
        </div>
      </div>
    </header>
  )
}
