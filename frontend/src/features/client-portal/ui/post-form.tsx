"use client";

import { useEffect, useId, useState, type ComponentProps, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { BigButton } from "./parts";

function useGoing() {
  const [going, setGoing] = useState(false);
  // Coming back with the phone's back button restores the page as it was left: busy, and useless.
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => { if (event.persisted) setGoing(false); };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);
  return [going, setGoing] as const;
}

const Submit = ({ going, label, busy, ...props }: { going: boolean; label: ReactNode; busy: string } & ComponentProps<typeof BigButton>) =>
  <BigButton type="submit" className="w-full" aria-busy={going} {...props}>{going && <Spinner aria-hidden="true" />}{going ? busy : label}</BigButton>;

/** One button that is a plain form: it works even if the scripts have not arrived. With them, it says it is working. */
export function PostForm({ action, label, busy, variant }: { action: string; label: string; busy: string; variant?: ComponentProps<typeof BigButton>["variant"] }) {
  const [going, setGoing] = useGoing();
  return <form action={action} method="post" onSubmit={event => { if (going) event.preventDefault(); else setGoing(true); }}>
    <Submit going={going} label={label} busy={busy} variant={variant} />
  </form>;
}

const WRONG = "Revisa tu correo: tiene que verse como nombre@empresa.com";

/** The address where a new link should arrive, for somebody who has no link at hand. */
export function EmailForm({ failed }: { failed: boolean }) {
  const [going, setGoing] = useGoing();
  const [wrong, setWrong] = useState(failed);
  // Without scripts the browser checks the address itself; with them, our own words do.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const id = useId();
  return <form action="/portal/api/renew" method="post" noValidate={ready} className="mt-4 flex flex-col gap-2" onSubmit={event => {
    const field = event.currentTarget.elements.namedItem("email") as HTMLInputElement;
    if (going || !field.checkValidity()) {
      event.preventDefault();
      if (!going) { setWrong(true); field.focus(); }
    } else setGoing(true);
  }}>
    <label htmlFor={id} className="text-[15px] font-semibold text-foreground">Tu correo</label>
    <Input id={id} name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} required maxLength={320} readOnly={going}
      aria-invalid={wrong} aria-describedby={wrong ? `${id}-error` : undefined} onChange={() => setWrong(false)} className="h-13 rounded-2xl px-4 text-base md:text-base" />
    {wrong && <p id={`${id}-error`} role="alert" className="text-[15px] leading-snug text-status-danger">{WRONG}</p>}
    <div className="mt-2"><Submit going={going} label="Mandarme un enlace nuevo" busy="Mandándolo" /></div>
  </form>;
}
