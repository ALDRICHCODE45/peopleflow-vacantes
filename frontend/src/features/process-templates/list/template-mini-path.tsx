import { cn } from "@/lib/utils";
import type { Column } from "../definition";
import { withClient } from "../edit";
import { columnIcon } from "../icons";

/** The path of a template, small: it is how each one is recognized. With little room the names are only for who listens. */
export function TemplateMiniPath({ columns, small = false }: { columns: Column[]; small?: boolean }) {
  return <ol aria-label="Su camino" className="flex w-full">{columns.map((column, index) => {
    const Icon = columnIcon(column), last = index === columns.length - 1;
    return <li key={column.key} className={cn("relative flex min-w-0 flex-col gap-1.5", last ? "flex-none" : "flex-1", !small && "@3xl/card:max-w-36")}>
      <span aria-hidden="true" className="flex items-center">
        <span className={cn("grid size-7 shrink-0 place-items-center rounded-[9px] ring-1 ring-border", !small && "@3xl/card:size-10 @3xl/card:rounded-[13px]",
          withClient(column) ? "bg-primary text-primary-foreground ring-primary" : cn("bg-card", column.key === "placement" && "text-status-success"))}><Icon strokeWidth={1.75} className={cn("size-4", !small && "@3xl/card:size-5")} /></span>
        {!last && <span className="mx-0.5 h-0.5 min-w-1 flex-1 rounded-full bg-border @3xl/card:mx-1.5" />}
      </span>
      <span className={cn("sr-only", !small && "@3xl/card:not-sr-only @3xl/card:line-clamp-2 @3xl/card:pr-3 @3xl/card:text-[13px] @3xl/card:leading-tight @3xl/card:text-muted-foreground", !small && column.purpose && "@3xl/card:font-semibold @3xl/card:text-foreground")}>{column.name}</span>
    </li>;
  })}</ol>;
}
