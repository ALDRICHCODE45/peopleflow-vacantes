"use client";

import * as React from "react";
import { ActionStatus } from "@/components/feedback/action-status";

/**
 * Set by the navigation island when a page link starts a client navigation and
 * consumed by the next page's position line: only a page change moves focus,
 * never a first load, a filter change or browser back/forward.
 */
let pageFocusRequested = false;
export function requestJobsPageFocus() {
  pageFocusRequested = true;
}

/** «Página X de Y · Mostrando a–b de N vacantes»; after a page change it takes focus (announcing the new range) and scrolls the results into view. */
export function JobsPagePosition({ children }: { children: React.ReactNode }) {
  const ref = React.useRef<HTMLParagraphElement>(null);
  React.useEffect(() => {
    if (!pageFocusRequested || !ref.current) return;
    pageFocusRequested = false;
    ref.current.focus({ preventScroll: true });
    ref.current.scrollIntoView?.({ block: "start" });
  }, []);
  return <p ref={ref} tabIndex={-1} data-jobs-position className="scroll-mt-24 text-sm tabular-nums text-muted-foreground outline-none max-md:sr-only">{children}</p>;
}

/** The stale page link was answered with page 1: say so once and put page 1's URL in the address bar without another request. */
export function JobsPageResetNotice({ href, text }: { href: string; text: string }) {
  React.useEffect(() => {
    if (`${window.location.pathname}${window.location.search}` !== href) window.history.replaceState(null, "", href);
  }, [href]);
  return <ActionStatus id="jobs-page-reset" tone="info" text={text} />;
}
