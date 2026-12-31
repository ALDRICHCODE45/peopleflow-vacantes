"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { VACANCY_CONFIG_SECTIONS, SECTION_ICONS } from "./sections";
import { useSectionFacts } from "./section-facts";

export function MobileSectionList() {
  const pathname = usePathname();
  const facts = useSectionFacts();
  return (
    <nav aria-label="Apartados de configuración" className="overflow-hidden rounded-2xl bg-card shadow-sm ring-1 ring-border">
      <ul>
        {VACANCY_CONFIG_SECTIONS.map(section => {
          const Icon = SECTION_ICONS[section.slug];
          return (
            <li key={section.slug} className="border-t border-border first:border-t-0">
              <Link href={`${pathname}/${section.slug}`}
                className="flex min-h-[76px] items-center gap-3 px-3.5 py-4 outline-none transition-colors hover:bg-muted focus-visible:pf-focus-outline">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/12 text-foreground ring-1 ring-primary/40">
                  <Icon aria-hidden="true" className="size-5" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-base font-semibold">{section.title}</span>
                  <span className="text-sm text-muted-foreground">{facts[section.slug] ?? section.fallback}</span>
                </span>
                <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
