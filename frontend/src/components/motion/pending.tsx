"use client";
import { useLinkStatus } from "next/link";

/** Inside a `Link`: while its page is on the way, the link already looks chosen (`data-pending`, for its parent to read) and, if it takes long, something moves. */
export function Pending({ className }: { className?: string }) {
  const { pending } = useLinkStatus();
  return pending ? <span aria-hidden="true" data-pending="" className={className} /> : null;
}
