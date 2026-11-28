"use client";

import { createElement } from "react";
import { CircleCheck, CircleAlert, TriangleAlert, Info } from "lucide-react";
import { sileo, type SileoOptions } from "sileo";

export type ActionResultOptions = {
  key: string;
  type: "success" | "error" | "warning" | "info";
  title: string;
  description?: string;
  reference?: { status?: number; code?: string; at?: string };
  action?: { title: string; onClick: () => void };
};

/** Errors stay twice the 6 s AppToaster default; never `null`, which Sileo never schedules to close (L1, L2). */
export const ERROR_DURATION_MS = 12_000;
/** A toast emitted this recently survives a route change: it announces the navigation it belongs to. */
export const NAVIGATION_GRACE_MS = 2_000;

/**
 * Sileo accepts an `id` at runtime (`merged.id ?? "sileo-default"`) but 0.1.5 does not declare it. Each emission gets
 * a fresh id derived from its key: Sileo removes a dismissed id 600 ms later by id, so reusing the key itself would
 * drop a toast re-emitted right after `dismissActionResult(key)`. Different keys therefore coexist.
 */
type IdentifiedOptions = SileoOptions & { id: string };
const toasts = new Map<string, { id: string; at: number }>();
let sequence = 0;
const icons = { success: CircleCheck, error: CircleAlert, warning: TriangleAlert, info: Info };
const timeFormat = new Intl.DateTimeFormat("es-MX", {
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

export function dismissActionResult(key: string) {
  const previous = toasts.get(key);
  if (previous !== undefined) sileo.dismiss(previous.id);
  toasts.delete(key);
}

/** Called by AppToaster on a pathname change: a result from an earlier page never lingers on the next one. */
export function dismissStaleResults(now = Date.now()) {
  for (const [key, toast] of toasts) if (now - toast.at > NAVIGATION_GRACE_MS) dismissActionResult(key);
}

export function notifyActionResult({ key, type, title, description, reference, action }: ActionResultOptions) {
  dismissActionResult(key);
  const date = reference?.at ? new Date(reference.at) : null;
  const time = date && !Number.isNaN(date.getTime()) ? timeFormat.format(date) : undefined;
  const details = type === "error" ? [
    reference?.status === undefined ? undefined : `HTTP ${reference.status}`,
    reference?.code,
    time,
  ].filter(Boolean).join(" · ") : "";
  const content = details ? createElement("div", { className: "flex flex-col gap-2" },
    description ? createElement("p", null, description) : null,
    createElement("p", { className: "text-xs text-muted-foreground" }, details),
  ) : description;
  const id = `${key}#${++sequence}`;
  const options: IdentifiedOptions = {
    id,
    title,
    description: content,
    icon: createElement(icons[type], { "aria-hidden": true }),
    // Sileo 0.1.5 has no close-button API and draws a single `button`; a caller's shortcut keeps that slot.
    button: action ?? { title: "Cerrar", onClick: () => { if (toasts.get(key)?.id === id) dismissActionResult(key); else sileo.dismiss(id); } },
    ...(type === "error" ? { duration: ERROR_DURATION_MS } : {}),
  };
  toasts.set(key, { id: sileo[type](options), at: Date.now() });
}
