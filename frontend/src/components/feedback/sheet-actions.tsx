"use client";

import { useEffect, type CSSProperties, type ReactNode } from "react";
import { cn } from "cn";
import { SheetFooter } from "@/components/ui/sheet";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";
import { ActionBar } from "./action-status";

/** Less than this above the keyboard, and the foot would cover the field being written; «Done» on the keyboard saves. */
const ROOM = 360;

/**
 * The foot of a side panel (rules §13.3): the only place for what the panel is for. It never scrolls away. The main
 * action goes last, at the right.
 *
 * On a phone the actions share the whole width and grow: fingers miss more at the bottom of the screen and in its
 * corners than at the center. They also rise above the on-screen keyboard, and the result line only takes room when
 * there is one.
 */
export function SheetActions({ status, children, className }: { status?: ReactNode; children: ReactNode; className?: string }) {
  const covered = useKeyboardInset(true);
  const keyboard = covered > 0 && window.innerHeight - covered >= ROOM ? covered : 0;
  // Rising may hide the field that opened the keyboard.
  useEffect(() => { if (keyboard > 0) document.activeElement?.scrollIntoView({ block: "nearest" }); }, [keyboard]);
  return <SheetFooter data-pf-sheet-actions="" style={keyboard > 0 ? { "--keyboard": `${keyboard}px` } as CSSProperties : undefined}
    className={cn("@container/foot border-t bg-card pb-[calc(--spacing(3)+var(--keyboard,env(safe-area-inset-bottom,0px)))] max-sm:px-4", className)}>
    <div className={cn(
      // A narrow panel has no room for the result line beside the actions: it goes above them.
      "max-sm:[&>*]:flex-col max-sm:[&>*]:items-stretch @max-[28rem]/foot:[&>*]:flex-col @max-[28rem]/foot:[&>*]:items-stretch",
      "max-sm:[&_[data-pf-action-bar-actions]]:flex-nowrap max-sm:[&_[data-pf-action-bar-actions]>*]:h-12 max-sm:[&_[data-pf-action-bar-actions]>*]:min-w-0 max-sm:[&_[data-pf-action-bar-actions]>*]:flex-1 max-sm:[&_[data-pf-action-bar-actions]>*]:leading-tight max-sm:[&_[data-pf-action-bar-actions]>*]:whitespace-normal",
      !status && "[&>*>:last-child]:hidden [&>*]:justify-end",
    )}><ActionBar status={status ?? null}>{children}</ActionBar></div>
  </SheetFooter>;
}
