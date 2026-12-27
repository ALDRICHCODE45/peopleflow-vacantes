"use client";

import { useCallback, useEffect, useState } from "react";
import { cn } from "cn";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface Said { text: string; undo?: () => void }
const SAID_MS = 10_000;

/** The last thing done in a page that is worked through one after another. It goes after ten seconds. */
export function useSaid() {
  const [said, setSaid] = useState<Said | null>(null);
  useEffect(() => { if (!said) return; const timer = setTimeout(() => setSaid(null), SAID_MS); return () => clearTimeout(timer); }, [said]);
  const say = useCallback((text: string, undo?: () => void) => setSaid({ text, undo }), []);
  return { said, say, hush: useCallback(() => setSaid(null), []) };
}

/**
 * What was done and its way back, at the bottom left of a page whose container is `relative`: a toast would cover what
 * the person does next. On a phone it goes over the page, within reach of the thumb.
 */
export function SaidBar({ said, busy = false, onUndo, className }: { said: Said | null; busy?: boolean; /** Before going back, to close the bar. */ onUndo?: () => void; className?: string }) {
  return <div role="status" className={cn("pointer-events-none z-20 max-lg:fixed max-lg:inset-x-4 max-lg:bottom-[calc(--spacing(4)+env(safe-area-inset-bottom,0px))] lg:absolute lg:bottom-4 lg:left-4", className)}>
    {said && <div className="pointer-events-auto flex min-h-12 w-fit max-w-full items-center gap-3 rounded-xl bg-foreground py-1 pr-1 pl-4 text-sm text-background shadow-lg max-lg:mx-auto motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2">
      <Check aria-hidden="true" className="size-4 shrink-0" /><span className="min-w-0 py-1.5">{said.text}</span>
      {said.undo ? <Button type="button" variant="ghost" className="h-10 shrink-0 font-semibold text-background underline underline-offset-4 hover:bg-background/15 hover:text-background" disabled={busy} onClick={() => { onUndo?.(); said.undo!(); }}>Deshacer</Button> : <span className="w-3" />}</div>}
  </div>;
}
