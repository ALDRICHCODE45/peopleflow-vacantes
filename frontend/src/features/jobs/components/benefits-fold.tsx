"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDownIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { PUBLIC_DETAIL_BENEFITS } from "./public-vacancy-layout";

/** Below `lg`: how many stay visible, and from how many on folding is worth a button. */
const VISIBLE = 5;
const FOLD_OVER = 7;

/** The interactive half of `BenefitsList`: icons arrive rendered, because the server cannot pass components here. */
export function BenefitsFold({ benefits }: { benefits: { label: string; icon: ReactNode }[] }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const folds = benefits.length > FOLD_OVER;
  return <div className="flex flex-col max-lg:gap-1">
    <ul id={id} className={PUBLIC_DETAIL_BENEFITS}>{benefits.map(({ label, icon }, key) => <li key={key} className={cn("flex min-w-0 items-center gap-3 max-lg:border-t max-lg:border-border max-lg:py-3 max-lg:first:border-t-0 max-lg:first:pt-0", folds && !open && key >= VISIBLE && "max-lg:hidden")}>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-background text-muted-foreground max-lg:hidden">{icon}</span><span className="min-w-0 text-sm break-words max-lg:text-base">{label}</span>
    </li>)}</ul>
    {folds && <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(value => !value)} className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg font-semibold text-primary-text outline-none active:opacity-70 focus-visible:pf-focus-outline lg:hidden">
      {open ? "Ver menos" : `Ver los ${benefits.length} beneficios`}<ChevronDownIcon aria-hidden="true" className={cn("size-4 transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")} />
    </button>}
  </div>;
}
