"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { Toaster, type SileoOptions } from "sileo";

import { dismissStaleResults } from "./notify";
import { useToastPlacement } from "./use-toast-placement";

// CSS tokens follow the existing document theme, including manual overrides.
// Pin Sileo's internal theme to avoid a second OS-theme listener; our scoped
// CSS and fill token own both schemes, including a manual choice over the OS.
const options: Partial<SileoOptions> = {
  fill: "var(--popover)",
  duration: 6000,
};

/** One app-wide host. Notifications are emitted only by confirmed user outcomes. */
export function AppToaster() {
  const placement = useToastPlacement();
  const pathname = usePathname();
  const previous = useRef(pathname);
  // The host lives in the root layout with Sileo's module store, so a toast outlived navigation (L2). Only a real
  // pathname change clears; results announced with that navigation keep their grace window (see notify.ts).
  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    dismissStaleResults();
  }, [pathname]);
  return (
    <div data-pf-toaster="" style={placement}>
      <Toaster position="bottom-right" theme="light" options={options} />
    </div>
  );
}
