import { cn } from "@/lib/utils";
import type { Column } from "../definition";
import { withClient } from "../edit";
import { columnIcon } from "../icons";

/** The path of a template inside something else: only its tiles. The names are for who listens. */
export function TemplateMiniPath({ columns }: { columns: Column[] }) {
  return <ol aria-label="Su camino" className="flex w-full">{columns.map((column, index) => {
    const Icon = columnIcon(column), last = index === columns.length - 1;
    return <li key={column.key} className={cn("relative flex min-w-0 items-center", last ? "flex-none" : "flex-1")}>
      <span aria-hidden="true" className={cn("grid size-7 shrink-0 place-items-center rounded-[9px] ring-1 ring-border", withClient(column) ? "bg-primary text-primary-foreground ring-primary" : cn("bg-card", column.key === "placement" && "text-status-success"))}><Icon strokeWidth={1.75} className="size-4" /></span>
      {!last && <span aria-hidden="true" className="mx-0.5 h-0.5 min-w-1 flex-1 rounded-full bg-border" />}
      <span className="sr-only">{column.name}</span>
    </li>;
  })}</ol>;
}
