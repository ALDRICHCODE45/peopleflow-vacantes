"use client";
import { useRef, useState } from "react";
import { es } from "date-fns/locale";
import { CalendarDays, Clock3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { clock } from "@/features/client-portal/dates";
import { moments, morning } from "../copy";

/** The API takes at most 60 days. */
const FARTHEST = 59;
const ahead = (count: number) => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), now.getDate() + count); };

export function SnoozeMenu({ busy, onChoose, label }: { busy: boolean; onChoose: (until: Date) => void; /** Said in full, inside a text, instead of «Posponer». */ label?: string }) {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return <><DropdownMenu open={open} onOpenChange={setOpen}>
    <DropdownMenuTrigger render={<Button ref={button} type="button" variant={label ? "ghost" : "outline"} className={label ? "-ml-3 min-h-11 text-primary-text" : "h-10 max-sm:size-10 max-sm:px-0"} disabled={busy} aria-busy={busy} aria-label={label ?? "Posponer"} />}>
      {busy ? <Spinner aria-hidden="true" /> : <Clock3 aria-hidden="true" />}<span className={label ? undefined : "max-sm:sr-only"}>{label ?? "Posponer"}</span></DropdownMenuTrigger>
    <DropdownMenuContent align={label ? "start" : "end"} className="w-60">
      {open && moments().map(moment => <DropdownMenuItem key={moment.key} className="min-h-11" onClick={() => onChoose(moment.at)}>{moment.label}<span className="ml-auto text-[13px] text-muted-foreground tabular-nums">{clock(moment.at.toISOString(), zone)}</span></DropdownMenuItem>)}
      <DropdownMenuItem className="min-h-11" onClick={() => setChoosing(true)}>Elegir día<CalendarDays aria-hidden="true" className="ml-auto" /></DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
  <Popover open={choosing} onOpenChange={setChoosing}><PopoverContent anchor={button} align={label ? "start" : "end"} finalFocus={button} aria-label="Elegir cuándo vuelve" className="w-auto p-2">
    <Calendar mode="single" className="[--cell-size:--spacing(10)]" captionLayout="dropdown" startMonth={ahead(1)} endMonth={ahead(FARTHEST)} locale={es} autoFocus defaultMonth={ahead(1)} disabled={[{ before: ahead(1) }, { after: ahead(FARTHEST) }]}
      onSelect={day => { setChoosing(false); if (day) onChoose(morning(day)); }} />
    <p className="px-2 pb-1 text-[13px] text-muted-foreground">Vuelve ese día a las 9:00 a.m.</p>
  </PopoverContent></Popover></>;
}
