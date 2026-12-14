import type { ReactNode } from "react";
import { CircleCheck, CircleAlert, TriangleAlert, Info } from "lucide-react";
import { cn } from "@/lib/utils";

const tones = {
  success: { icon: CircleCheck, color: "text-status-success" },
  error: { icon: CircleAlert, color: "text-status-danger" },
  warning: { icon: TriangleAlert, color: "text-status-review" },
  info: { icon: Info, color: "text-status-info" },
};

/**
 * Fixed space below an action for its result line. It is rendered before any
 * result so a status appearing or changing never moves the action itself.
 */
export function ActionStatusSlot({ children }: { children?: ReactNode }) {
  return <div data-pf-action-status-slot="" className="flex min-h-10 items-center">{children}</div>;
}

/**
 * Compact action footer row (rules §12): the actions sit on the right and the reserved
 * status slot on the left of the same row, top-aligned so a status that appears or wraps
 * never moves the actions. The actions stay first in the DOM for reading order.
 */
export function ActionBar({ status, children }: { status: ReactNode; children: ReactNode }) {
  return (
    <div data-pf-action-bar="" className="flex w-full items-start gap-3">
      <div data-pf-action-bar-actions="" className="flex shrink-0 flex-wrap justify-end gap-2">{children}</div>
      <div className="order-first min-w-0 flex-1"><ActionStatusSlot>{status}</ActionStatusSlot></div>
    </div>
  );
}

export function ActionStatus({ id, tone, text, action }: {
  id: string;
  tone: keyof typeof tones;
  text: string;
  action?: ReactNode;
}) {
  const Icon = tones[tone].icon;
  return (
    <div id={id} role="status" className={cn("flex flex-wrap items-center gap-2 text-sm", tones[tone].color)}>
      {/* Icon and text wrap together, so a long text never leaves the icon alone on its own line. */}
      <span className="flex min-w-0 items-start gap-2">
        <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>{text}</span>
      </span>
      {action}
    </div>
  );
}
