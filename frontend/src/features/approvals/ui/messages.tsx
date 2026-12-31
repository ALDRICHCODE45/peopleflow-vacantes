"use client";
import { MemberFace } from "@/features/avatars/ui/member-face";
import { accentAvatar } from "@/lib/accent";
import { cn } from "cn";
import { useId, useRef, useState } from "react";
import { ActionStatus } from "@/components/feedback/action-status";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { when } from "@/features/client-portal/dates";
import { givenName } from "@/features/client-portal/model";
import { reach } from "@/features/clients/reach";
import type { Result } from "@/features/clients/model";
import { MAX_TEXT, OVER, refusal, type Message } from "../model";

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** What was asked and replied. Who wrote it says whose it is; the background only helps. */
export function Messages({ messages, mySide }: { messages: readonly Message[]; mySide: Message["side"] }) {
  if (messages.length === 0) return null;
  return <ul className="flex flex-col gap-2">{messages.map(msg =>
    <li key={msg.id} className="flex items-start gap-2.5"><MemberFace name={msg.author_name} className="mt-0.5 size-9" fallbackClassName={cn("text-xs", accentAvatar)} /><div className={`min-w-0 flex-1 rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${msg.side === mySide ? "bg-brand-selected" : "bg-card ring-1 ring-border"}`}>
      <p className="text-[13px] font-medium text-muted-foreground">{givenName(msg.author_name)} · {when(msg.created_at, zone())}</p>
      <p className="mt-0.5 whitespace-pre-wrap break-words">{msg.body}</p>
    </div></li>
  )}</ul>;
}

/** The text may live in the page, when going to something else and back must not lose it. */
export function MessageForm({ label, submitLabel, draft, onSend, onSent, onCancel, onOver }: {
  label: string; submitLabel: string; draft?: readonly [string, (text: string) => void];
  onSend: (body: string, id: string) => Promise<Result<null>>; onSent?: () => void; onCancel?: () => void; onOver?: (said: string) => void;
}) {
  const id = useId(), own = useState(""), [text, setText] = draft ?? own, [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  // The same words have the same id until they arrive, so that trying again never writes them twice; other words are another message.
  const last = useRef<{ id: string; body: string } | null>(null), running = useRef(false);

  async function send() {
    const body = text.trim();
    if (running.current || !body) return;
    if (last.current?.body !== body) last.current = { id: crypto.randomUUID(), body };
    running.current = true; setBusy(true); setError(null);
    const result = await reach(onSend(body, last.current.id));
    running.current = false; setBusy(false);
    if (result.ok) { last.current = null; setText(""); onSent?.(); return; }
    if (OVER.includes(result.code) && onOver) return onOver(refusal(result.code, result.data));
    setError(refusal(result.code, result.data));
  }

  return <div className="flex flex-col gap-2">
    <label htmlFor={id} className="text-sm font-medium">{label}</label>
    <Textarea id={id} rows={3} maxLength={MAX_TEXT} value={text} onChange={e => setText(e.target.value)} className="min-h-20 bg-card text-base lg:text-sm" />
    <div className="flex flex-wrap gap-2">
      <Button type="button" className="h-10 max-sm:h-11" disabled={busy || !text.trim()} aria-busy={busy} onClick={() => void send()}>{busy && <Spinner aria-hidden="true" data-icon="inline-start" />}{submitLabel}</Button>
      {onCancel && <Button type="button" variant="ghost" className="h-10 max-sm:h-11" disabled={busy} onClick={onCancel}>Cancelar</Button>}
    </div>
    {error && <ActionStatus id={`${id}-error`} tone="error" text={error} />}
  </div>;
}
