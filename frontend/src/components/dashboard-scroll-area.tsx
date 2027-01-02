"use client"

import * as React from "react"
import { usePathname } from "next/navigation"

import { play } from "@/components/motion/motion"
import { useDepartures } from "@/components/motion/travel"

/** Two pages of the same vacancy: its name and its tabs stay. */
function sameThing(one: string | null, other: string | null): boolean {
  const head = (path: string | null) => path?.split("/").slice(0, 4).join("/")
  return (one?.split("/").length ?? 0) > 4 && head(one) === head(other)
}

/**
 * Content region shared by the candidate and company dashboard shells. From md its
 * fixed height (viewport minus the provider's md:py-3 = 2 x 0.75rem, minus the header
 * bar) makes the shell's inset a viewport-tall card whose four rounded corners always
 * show, and it is the card's only scroller (its bottom radius matches the inset's
 * rounded-3xl so neither the content nor the scrollbar pokes past the corners): it
 * starts below the header bar (which pages render inside it but which is absolutely
 * pinned to the inset) and keeps sticky asides, `scroll-mt` anchors and sticky save
 * bars relative to the card. Below md it carries no overflow, so phones keep the
 * normal document scroll. It must stay unpositioned so the header resolves against
 * the inset.
 *
 * The window no longer scrolls on md+, so Next's scroll-to-top on navigation
 * cannot reach this region: a pathname change resets it instantly (no smooth
 * scroll, so reduced-motion needs no special case). Search-param changes keep
 * the position (in-page selection such as `?postulacion=`).
 *
 * `slot` names the region per area (`data-slot`), so each shell keeps its own hook.
 */
export function DashboardScrollArea({ slot, children }: Readonly<{ slot: string; children: React.ReactNode }>) {
  const pathname = usePathname()
  const ref = React.useRef<HTMLDivElement>(null)
  const previous = React.useRef(pathname)
  useDepartures()

  // Before the new page is painted, so it is never seen twice.
  React.useLayoutEffect(() => {
    const from = previous.current
    if (from === pathname) return
    previous.current = pathname
    const area = ref.current
    if (!area) return
    area.scrollTop = 0
    // Between the tabs of one thing (`/empresa/vacantes/<id>/…`) only what is under them changes.
    const inside = sameThing(from, pathname) ? area.querySelector("[data-pf-view]") : null
    play(inside ?? area, [{ opacity: 0 }, { opacity: 1 }], 200)
  }, [pathname])

  return (
    <div
      ref={ref}
      data-slot={slot}
      className="flex flex-1 flex-col md:mt-(--header-height) md:h-[calc(100dvh-1.5rem-var(--header-height))] md:min-h-0 md:flex-none md:overflow-y-auto md:overscroll-contain md:rounded-b-3xl"
    >
      {children}
    </div>
  )
}
