"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Users } from "lucide-react";
import { cn } from "cn";
import { notifyActionResult } from "@/components/feedback/notify";
import { ActionStatus } from "@/components/feedback/action-status";
import { SectionEmpty } from "@/components/feedback/state-card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import type { Result } from "@/features/clients/model";
import { reach } from "@/features/clients/reach";
import { pipelineLoadReason } from "@/features/employer-vacancies/vacancy-config/columns-module";
import { ConfigReadOnlyNotice, useConfigLifecycle } from "@/features/employer-vacancies/vacancy-config/lifecycle";
import { DraftEditErrorState } from "@/features/jobs/drafts/reopen/error-state";
import { initials } from "@/lib/initials";
import { formatDate } from "@/features/vacancy-team/model";
import type { Portal } from "@/features/process-templates/model";
import { loadClientViewAction, setContactSeesAction, changeClientViewAction } from "../actions";
import type { ClientView, ContactView } from "../model";
import { WhatTheySee } from "./what-they-see";
import { ClientViewSkeleton } from "./loading";

const NOTHING: Portal = { progress: false, people: false, agreements: false, documents: false, times: false };
const notice = { key: "client-view" };

export function ClientViewModule({ draftId }: { draftId: string }) {
  const [attempt, setAttempt] = useState(0), { readOnly } = useConfigLifecycle();
  const [loaded, setLoaded] = useState<{ id: string; data?: ClientView; error?: string } | null>(null);
  useEffect(() => {
    let current = true;
    void reach(loadClientViewAction(draftId)).then(result => { if (current) setLoaded({ id: draftId, ...(result.ok ? { data: result.data } : { error: result.code === "uncertain" ? "no_response" : result.code }) }); });
    return () => { current = false; };
  }, [draftId, attempt]);

  if (loaded?.id !== draftId) return <ClientViewSkeleton />;
  if (!loaded.data) return <DraftEditErrorState reason={pipelineLoadReason(loaded.error ?? "")} onRetry={() => { setLoaded(null); setAttempt(v => v + 1); }} />;
  return <Content key={draftId} draftId={draftId} start={loaded.data} readOnly={readOnly} />;
}

/** Only what was pressed: over what another person saved meanwhile, or over a change that failed, the rest stays as it is. */
const changed = (from: Portal, to: Portal): Partial<Portal> => Object.fromEntries(Object.entries(to).filter(([key, on]) => from[key as keyof Portal] !== on));

function Content({ draftId, start, readOnly }: { draftId: string; start: ClientView; readOnly: boolean }) {
  const [now, setNow] = useState(start), [going, setGoing] = useState<{ id: number; sees?: { contact: string; on: boolean }; view?: Partial<Portal> }[]>([]);
  const latest = useRef(start), line = useRef(Promise.resolve()), count = useRef(0);
  const put = (data: ClientView) => { latest.current = data; setNow(data); };

  // What there is, and over it what was just pressed and is still on its way.
  const contacts = now.contacts.map(contact => going.reduce((shown, { sees }) => sees?.contact === contact.id ? { ...shown, sees: sees.on } : shown, contact));
  const view = going.reduce<Portal>((shown, change) => ({ ...shown, ...change.view }), now.view ?? NOTHING);

  /** One after another, each over what the one before left. */
  function send(change: Omit<(typeof going)[number], "id">, save: () => Promise<Result<unknown>>, done?: () => void) {
    const id = ++count.current;
    setGoing(all => [...all, { ...change, id }]);
    line.current = line.current.then(async () => {
      const result = await save();
      if (result.ok) done?.();
      else if (result.code === "process_settings_changed" || result.code === "not_found") {
        const fresh = await reach(loadClientViewAction(draftId));
        if (fresh.ok) put(fresh.data);
        notifyActionResult({ ...notice, type: "warning", title: "Alguien la cambió antes", description: "Así está ahora. Si todavía hace falta, cámbiala otra vez." });
      } else notifyActionResult({ ...notice, type: "error", title: "No se guardó el cambio", description: result.code === "forbidden" ? "No tienes permiso para configurar esta vacante." : "Sigue como estaba. Vuelve a intentar.", reference: result.reference });
      setGoing(all => all.filter(other => other.id !== id));
    });
  }

  function toggleContact({ id, full_name: name, sees }: ContactView) {
    const on = !sees;
    send({ sees: { contact: id, on } }, () => reach(setContactSeesAction(draftId, id, on)), () => {
      put({ ...latest.current, contacts: latest.current.contacts.map(contact => contact.id === id ? { ...contact, sees: on } : contact) });
      notifyActionResult({ ...notice, type: "success", title: on ? `${name} ya ve esta vacante` : `${name} ya no ve esta vacante`, description: on ? undefined : "Lo que ya le mandaste se queda como está.", person: name });
    });
  }

  function changeView(next: Portal) {
    const pressed = changed(view, next);
    send({ view: pressed }, async () => {
      const result = await reach(changeClientViewAction(draftId, { version: latest.current.version, ...(latest.current.view ?? NOTHING), ...pressed }));
      if (result.ok) put({ ...latest.current, version: result.data.version, view: result.data.settings.client.portal ?? null });
      return result;
    });
  }

  const infoId = useId();
  return <section aria-labelledby="client-view-heading" className="flex flex-col gap-6">
    {readOnly && <ConfigReadOnlyNotice />}

    {contacts.length > 0
      ? <ContactsSection contacts={contacts} readOnly={readOnly} onToggle={toggleContact} />
      : <div className="flex flex-col gap-1">
          <h3 className="font-heading text-base font-semibold">Quién la ve</h3>
          <p className="text-sm text-pretty text-muted-foreground">Cada persona ve solo las vacantes que le compartes.</p>
          <SectionEmpty icon={Users} tone="empty" title="Todavía no hay a quién mostrársela" description="Agrega a los contactos de este cliente y elige quién ve esta vacante." primaryAction={{ label: "Ir a Clientes", href: "/empresa/clientes" }} className="mt-2" />
        </div>}

    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h3 id="client-view-heading" className="font-heading text-base font-semibold">Qué se ve</h3>
        <p className="text-sm text-pretty text-muted-foreground">Lo que cambies aquí es solo para esta vacante. La plantilla se queda igual.</p>
      </div>
      {now.view === null && <ActionStatus id={infoId} tone="info" text="Esta vacante es de antes de este portal, así que tu cliente todavía no ve cómo va. Enciende lo que quieras mostrarle." />}
      <WhatTheySee value={view} readOnly={readOnly} onChange={changeView} />
    </div>
  </section>;
}

function ContactsSection({ contacts, readOnly, onToggle }: { contacts: ContactView[]; readOnly: boolean; onToggle: (c: ContactView) => void }) {
  return <div className="flex flex-col gap-4">
    <div className="flex flex-col gap-1">
      <h3 className="font-heading text-base font-semibold">Quién la ve</h3>
      <p className="text-sm text-pretty text-muted-foreground">Cada persona ve solo las vacantes que le compartes.</p>
    </div>
    <Card className="gap-0 py-0">
      <ul className="divide-y divide-border">
        {contacts.map(contact => <ContactRow key={contact.id} contact={contact} readOnly={readOnly} onToggle={() => onToggle(contact)} />)}
      </ul>
    </Card>
  </div>;
}

function ContactRow({ contact, readOnly, onToggle }: { contact: ContactView; readOnly: boolean; onToggle: () => void }) {
  const role = contact.can_decide ? "Puede responder" : "Solo mira";
  const entry = contact.last_seen_at ? `Entró el ${formatDate(contact.last_seen_at)}` : "Todavía no entra";
  return <li className="flex items-center gap-x-4 px-5 py-4 max-sm:px-4">
    <Avatar>
      <AvatarFallback>{initials(contact.full_name)}</AvatarFallback>
    </Avatar>
    <div className="min-w-0 flex-1">
      <p className={cn("text-[15px] leading-snug font-semibold text-pretty break-words", !contact.sees && "text-muted-foreground")}>{contact.full_name}</p>
      <p className="mt-0.5 text-sm leading-snug text-pretty break-words text-muted-foreground">{role}. {entry}</p>
      {contact.sees && !contact.last_seen_at && <p className="mt-0.5 text-sm leading-snug text-muted-foreground">Su enlace le llega con los candidatos que le mandes.</p>}
    </div>
    <Switch checked={contact.sees} disabled={readOnly} aria-label={`Ve esta vacante, ${contact.full_name}`} onCheckedChange={onToggle} />
  </li>;
}

