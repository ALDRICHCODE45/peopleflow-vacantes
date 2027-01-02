"use client";
import { useEffect, useState, type ReactNode } from "react";
import { still } from "./motion";

const CLOSING = 240;
const moves = () => typeof Element !== "undefined" && typeof Element.prototype.animate === "function" && !still();
/** Something that opens in its place and pushes the rest, and leaves the same way. Closed, it is not in the page: nobody reads it nor reaches it. */
export function Unfold({ open, children, className }: { open: boolean; children: ReactNode; className?: string }) {
  const [kept, setKept] = useState<ReactNode>(null);
  // What is shown while it closes is the last thing it had.
  const [there, setThere] = useState(open);
  if (open && !there) setThere(true);
  if (open && kept !== children) setKept(children);
  useEffect(() => {
    if (open || !there) return;
    const timer = setTimeout(() => { setThere(false); setKept(null); }, CLOSING);
    return () => clearTimeout(timer);
  }, [open, there]);
  if (!open && (!there || !moves())) return null;
  return <div className={`pf-unfold ${className ?? ""}`} data-open={open || undefined} inert={!open}><div>{open ? children : kept}</div></div>;
}
