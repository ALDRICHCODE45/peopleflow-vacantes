import { cn } from "@/lib/utils";
import type { Column } from "../definition";
import { withClient } from "../edit";
import { columnIcon } from "../icons";
import styles from "../map/map.module.css";

const HALF = "absolute top-1/2 h-0.5 -translate-y-1/2 bg-[var(--line)]";

/** The map of a template seen from far away: the same ground, the same tiles and the same zone for the client. With little room the names are only for who listens. */
export function TemplatePath({ columns }: { columns: Column[] }) {
  return <div className={cn(styles.map, styles.canvas, "rounded-2xl px-1 py-3 ring-1 ring-border ring-inset @3xl/card:px-3 @3xl/card:py-4")}>
    <ol aria-label="Su camino" className="flex">{columns.map((column, index) => {
      const Icon = columnIcon(column), client = withClient(column), before = columns[index - 1], after = columns[index + 1];
      return <li key={column.key} className={cn("relative flex min-w-0 flex-1 flex-col items-center gap-2 py-2 @3xl/card:pt-3.5 @3xl/card:pb-3", client && "bg-primary/8 dark:bg-primary/15", client && !(before && withClient(before)) && "rounded-l-xl @3xl/card:rounded-l-2xl", client && !(after && withClient(after)) && "rounded-r-xl @3xl/card:rounded-r-2xl")}>
        <span aria-hidden="true" className="relative flex w-full justify-center">
          {before && <span className={cn(HALF, "right-[calc(50%+16px)] left-0 @3xl/card:right-[calc(50%+31px)]")} />}
          {after && <span className={cn(HALF, "right-0 left-[calc(50%+16px)] @3xl/card:left-[calc(50%+31px)]")} />}
          <span className={cn(styles.raised, "grid size-7 place-items-center rounded-[9px] @3xl/card:size-12 @3xl/card:rounded-2xl", client ? "bg-primary text-primary-foreground" : cn("bg-card", column.key === "placement" && "text-status-success"))}>
            <Icon strokeWidth={1.75} className="size-4 @3xl/card:size-5.5" /></span>
        </span>
        <span className="sr-only @3xl/card:not-sr-only @3xl/card:line-clamp-2 @3xl/card:px-1.5 @3xl/card:text-center @3xl/card:text-[13px] @3xl/card:leading-tight @3xl/card:font-medium @3xl/card:text-balance">{column.name}</span>
      </li>;
    })}</ol>
  </div>;
}
