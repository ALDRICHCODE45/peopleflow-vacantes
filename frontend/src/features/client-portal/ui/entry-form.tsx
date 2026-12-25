"use client";

import { useEffect, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { BigButton } from "./parts";

/** A plain form: it enters even if the scripts have not arrived. With them, the button says that it is working. */
export function EntryForm({ label }: { label: string }) {
  const [going, setGoing] = useState(false);
  // Coming back with the phone's back button restores the page as it was left: busy, and useless.
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => { if (event.persisted) setGoing(false); };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);
  return <form action="/portal/api/enter" method="post" onSubmit={event => { if (going) event.preventDefault(); else setGoing(true); }}>
    <BigButton type="submit" className="w-full" aria-busy={going}>{going && <Spinner aria-hidden="true" />}{going ? "Entrando" : label}</BigButton>
  </form>;
}
