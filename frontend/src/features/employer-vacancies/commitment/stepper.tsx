"use client";

import { useEffect, useRef } from "react";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";

const HOLD_MS = 400, EACH_MS = 90;

/** A number inside a sentence: written, or one by one, also by holding. `one` is what is counted («Un candidato»). */
export function Stepper({ id, label, one, value, max, disabled, invalid, describedBy, onChange, onLeave }: { id: string; label: string; one: string; value: string; max: number; disabled: boolean; invalid: boolean; describedBy: string; onChange: (value: string) => void; onLeave: () => void }) {
  const now = useRef(value), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  now.current = value;
  const known = /^\d+$/.test(value.trim()) ? Number(value) : null;
  /** What is written and is not a number starts again from one. False when there is nowhere to go. */
  const step = (by: 1 | -1): boolean => {
    const from = /^\d+$/.test(now.current.trim()) ? Number(now.current) : 0, next = Math.min(max, Math.max(1, from + by));
    if (String(next) === now.current) return false;
    now.current = String(next); onChange(now.current);
    return true;
  };
  const stop = () => clearTimeout(timer.current);
  const hold = (by: 1 | -1) => {
    // Let go anywhere: the button may have turned off under the finger.
    window.addEventListener("pointerup", stop, { once: true }); window.addEventListener("pointercancel", stop, { once: true });
    const again = () => { if (step(by)) timer.current = setTimeout(again, EACH_MS); };
    stop(); timer.current = setTimeout(again, HOLD_MS);
    step(by);
  };
  useEffect(() => stop, []);
  const button = (by: 1 | -1) => <Button type="button" variant="ghost" size="icon" aria-label={`${one} ${by > 0 ? "más" : "menos"}`} aria-controls={id}
    disabled={disabled || (by > 0 ? known !== null && known >= max : known === null || known <= 1)} className="size-11 rounded-lg hover:bg-card md:size-10"
    onPointerDown={event => { if (!event.button) hold(by); }} onClick={event => { if (event.detail === 0) step(by); }}>{by > 0 ? <Plus aria-hidden="true" /> : <Minus aria-hidden="true" />}</Button>;
  return <span data-invalid={invalid || undefined} className="inline-flex items-center rounded-xl bg-muted focus-within:pf-focus-outline data-invalid:ring-2 data-invalid:ring-destructive">
    {button(-1)}
    <input id={id} type="text" inputMode="numeric" autoComplete="off" aria-label={label} aria-invalid={invalid} aria-describedby={describedBy} value={value} disabled={disabled} onChange={event => onChange(event.target.value)} onBlur={onLeave}
      style={{ width: `${Math.max(2, value.length + 1)}ch` }} className="h-11 max-w-24 bg-transparent text-center text-base font-semibold tabular-nums outline-none disabled:opacity-50 md:h-10" />
    {button(1)}
  </span>;
}
