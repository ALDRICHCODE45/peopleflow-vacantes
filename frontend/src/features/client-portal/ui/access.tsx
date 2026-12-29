"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Me } from "../model";
import { PersonAvatar } from "./parts";
import { AccessSheet } from "./sheets";

/** Who is inside, how to leave, and everything they were sent. */
export function Access({ me, groups }: { me: Me; groups: number }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button variant="ghost" aria-label={`Tu acceso: ${me.contact_name}`} onClick={() => setOpen(true)} className="size-11 rounded-xl"><PersonAvatar name={me.contact_name} size="sm" /></Button>
    <AccessSheet open={open} onClose={() => setOpen(false)} name={me.contact_name} agency={me.agency_name} others={Math.max(groups - 1, 0)} />
  </>;
}

/** The page waits in a pocket for days: coming back to it brings how things are now. */
export function FreshOnReturn() {
  const router = useRouter();
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === "visible") router.refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [router]);
  return null;
}
