"use client";

import "@/features/client-portal/portal.css";
import { useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { givenName, visible, type Group } from "@/features/client-portal/model";
import { CandidateView, DecisionBar } from "@/features/client-portal/ui/candidate-view";
import { GroupView } from "@/features/client-portal/ui/group-view";
import { AgencyBar, BigButton, BottomBar, PersonAvatar } from "@/features/client-portal/ui/parts";

const IDLE = { busy: null, error: null, changing: false, beaten: false } as const;
const nothing = () => {};

export type Shown = { page: "group" } | { page: "candidate"; id: string };

/**
 * The client's own screens, not a drawing of them: what changes there changes here. It can be read and scrolled, but it
 * cannot answer for the client.
 */
export function ClientPreview({ group, agency, reader, shown, onShow, className }: { group: Group; agency: string; reader: string; shown: Shown; onShow: (next: Shown) => void; className?: string }) {
  const [told, setTold] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const scroller = useRef<HTMLDivElement>(null);
  const item = shown.page === "candidate" ? group.items.find(entry => entry.id === shown.id) ?? group.items[0] : undefined;
  const page = item?.id ?? "group";
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => { scroller.current?.scrollTo?.(0, 0); }, [page]);
  const tell = () => { setTold(true); clearTimeout(timer.current); timer.current = setTimeout(() => setTold(false), 2600); };
  const many = visible(group.items).length > 1;

  return <section aria-label={`Vista previa: lo que verá ${reader}`} className={cn("flex min-h-0 flex-col items-center gap-3", className)}>
    <div className="flex min-h-11 w-full items-center justify-between gap-3">
      <h3 className="text-sm font-semibold">Lo que verá {reader}</h3>
      {many && <ToggleGroup aria-label="Qué ver" variant="segmented" value={[shown.page]} onValueChange={value => { const next = value[0]; if (next === "group") onShow({ page: "group" }); else if (next === "candidate") onShow({ page: "candidate", id: item?.id ?? group.items[0].id }); }}>
        <ToggleGroupItem value="group">Grupo</ToggleGroupItem><ToggleGroupItem value="candidate">Candidato</ToggleGroupItem>
      </ToggleGroup>}
    </div>
    <div className="pf-portal relative flex min-h-0 w-full max-w-[23.25rem] flex-1 flex-col overflow-hidden rounded-[2.5rem] border-[7px] border-foreground/85 bg-background text-base shadow-xl">
      {item
        ? <><p className="flex min-h-11 flex-none items-center justify-end px-4 text-sm text-muted-foreground tabular-nums">{many && `${group.items.indexOf(item) + 1} de ${group.items.length}`}</p>
            <div ref={scroller} tabIndex={0} role="group" aria-label={`Página de ${givenName(item.candidate_name)}`} className="@container min-h-0 flex-1 overflow-y-auto overscroll-contain outline-none focus-visible:pf-focus-outline-inset"><CandidateView item={item} morph={false} onCv={tell} onAsk={tell} preview /></div>
            <DecisionBar item={item} state={IDLE} canDecide single={!many} onApprove={tell} onReject={tell} onRetry={nothing} onChange={nothing} onKeep={nothing} onAsk={tell} onNext={nothing} onSummary={nothing} /></>
        : <><AgencyBar agency={agency} action={<span className="px-2"><PersonAvatar name={reader} size="sm" /></span>} />
            <div ref={scroller} tabIndex={0} role="group" aria-label="Página del grupo" className="@container min-h-0 flex-1 overflow-y-auto overscroll-contain outline-none focus-visible:pf-focus-outline-inset"><GroupView batch={group.batch} items={group.items} onOpen={id => onShow({ page: "candidate", id })} preview /></div>
            <BottomBar><BigButton className="w-full" onClick={() => onShow({ page: "candidate", id: group.items[0].id })}>Empezar con {givenName(group.items[0].candidate_name)}</BigButton></BottomBar></>}
      <p role="status" className={cn("pointer-events-none absolute inset-x-3.5 bottom-24 z-20 rounded-2xl bg-foreground px-3.5 py-3 text-center text-sm font-medium text-background transition-[opacity,translate] duration-200 motion-reduce:transition-none", told ? "opacity-100" : "translate-y-1.5 opacity-0")}>{told ? `Es una vista previa. Aquí responde ${reader}.` : ""}</p>
    </div>
  </section>;
}
