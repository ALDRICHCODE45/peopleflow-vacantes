import { PeopleFlowLogo } from "@/components/brand/logo";
import { BOARD_CONTAINER } from "./board-frame";
import { BOARD_FOOTER, siteHref } from "./board-nav";

/**
 * The marketing site's footer (marketing/src/components/Footer.astro) under the public board (odd/tasks/public-board-chrome.md
 * S6): brand + tagline, the three columns, the legal row. Same geometry: 1280 container (32 px gutters, 20 on phones),
 * 64/32 px padding, 1.5fr 1fr 1fr 1fr → 2 columns below 1024 → 1 below 560. Static: no session, cacheable (S7).
 */
export function PublicBoardFooter() {
  const year = new Date().getFullYear();
  return <footer data-pf-board-footer="" className="mt-16 border-t border-border pt-16 pb-8">
    <div className={BOARD_CONTAINER}>
      <div className="grid grid-cols-1 gap-8 min-[560px]:grid-cols-2 min-[560px]:gap-10 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <div className="min-[560px]:col-span-full lg:col-span-1">
          <a href={siteHref("")} aria-label="PeopleFlow, inicio" className="inline-flex min-h-11 items-center rounded-lg lg:min-h-10 outline-none focus-visible:pf-focus-outline">
            <PeopleFlowLogo className="h-7 w-auto" />
          </a>
          <p className="mt-4 max-w-[36ch] text-[15px] text-muted-foreground">{BOARD_FOOTER.tagline}</p>
        </div>
        {BOARD_FOOTER.columns.map(column => <nav key={column.title} aria-label={column.title}>
          <h2 className="mb-3.5 text-xs leading-[1.3] font-semibold text-foreground">{column.title}</h2>
          <ul>
            {column.links.map(link => <li key={link.label + link.href}>
              <a href={link.href} className="block py-1.5 text-[15px] max-lg:flex max-lg:min-h-11 max-lg:flex-col max-lg:justify-center text-muted-foreground hover:text-foreground hover:underline">
                {link.label}
                {link.note && <small className="block text-xs">{link.note}</small>}
              </a>
            </li>)}
          </ul>
        </nav>)}
      </div>
      <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6 text-sm text-muted-foreground">
        <span>© {year} PeopleFlow — Todos los derechos reservados.</span>
        <nav aria-label="Legal">
          <ul className="flex gap-5">
            {BOARD_FOOTER.legal.map(link => <li key={link.href}><a href={link.href} className="inline-flex min-h-11 items-center underline lg:min-h-9 underline-offset-2 hover:text-foreground">{link.label}</a></li>)}
          </ul>
        </nav>
      </div>
    </div>
  </footer>;
}
