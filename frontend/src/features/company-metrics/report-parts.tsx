import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** What the reports of deliveries and of clients are made of: cards with a title, and rows that compare. */
export const LINK = "inline-flex min-h-11 items-center gap-0.5 rounded-md text-sm font-semibold text-primary-text outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring";
export const COLUMN = "contents @5xl/main:flex @5xl/main:min-w-0 @5xl/main:flex-col @5xl/main:gap-4";
export const ROW = "-mx-2.5 grid w-[calc(100%+20px)] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-1 rounded-2xl px-2.5 py-2 text-left min-h-[58px]";
export const Key = ({ className, children }: { className: string; children: ReactNode }) => <span className="inline-flex items-center gap-2"><span aria-hidden="true" className={cn("rounded-full bg-primary", className)} />{children}</span>;
export const Name = ({ name, detail }: { name: string; detail: string }) => <span className="min-w-0 leading-tight"><span className="block text-[15px] font-semibold wrap-anywhere">{name}</span><span className="mt-0.5 block text-[13px] text-muted-foreground">{detail}</span></span>;
export function Box({ title, caption, action, children }: { title: string; caption?: string; action?: ReactNode; children: ReactNode }) {
  return <Card className="gap-3 p-[22px]"><header className="flex flex-wrap items-center gap-x-4 gap-y-2.5"><div className="min-w-52 flex-1"><h3 className="text-[17px] leading-snug font-semibold tracking-tight">{title}</h3>{caption && <p className="mt-0.5 text-sm text-pretty text-muted-foreground">{caption}</p>}</div>{action}</header>{children}</Card>;
}
