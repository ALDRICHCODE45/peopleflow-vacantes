"use client";

import { Toast } from "@base-ui/react/toast";

export type ToastType = "success" | "error" | "warning" | "info";

export type ActionResultOptions = {
  /** One notice per action: a new result with the same key changes the notice that is there. */
  key: string;
  type: ToastType;
  title: string;
  description?: string;
  reference?: { status?: number; code?: string; at?: string };
  /**
   * A shortcut to something that also exists on the screen. It closes the notice; when it returns a promise the button
   * says that it is working until it ends, or until the same key says how it ended.
   */
  action?: { title: string; onClick: () => unknown };
  /** Whom it is about, when it is about somebody: their initials take the place of the icon. */
  person?: string;
};

/** What the card needs besides the title and the description. */
export type ToastData = Pick<ActionResultOptions, "action" | "person"> & { reference?: string };
type Notice = Parameters<typeof toasts.add>[0] & { id: string };

export const DURATION_MS = 6_000;
/** Errors stay twice as long; never for ever. */
export const ERROR_DURATION_MS = 12_000;
/** A notice given this recently survives a route change: it announces the navigation it belongs to. */
export const NAVIGATION_GRACE_MS = 2_000;

/** Only `AppToaster` renders it, and only this file writes in it. */
export const toasts = Toast.createToastManager<ToastData>();

const given = new Map<string, number>();
/** Given before the host was there: the manager keeps nothing for who has not subscribed yet. */
const early = new Map<string, Notice>();
let hosted = false;

export function connectToastHost() {
  hosted = true;
  early.forEach(notice => toasts.add(notice));
  early.clear();
  return () => { hosted = false; };
}

export function dismissActionResult(key: string) {
  early.delete(key);
  if (given.delete(key)) toasts.close(key);
}

/** Called by AppToaster on a pathname change: a result from an earlier page never lingers on the next one. */
export function dismissStaleResults(now = Date.now()) {
  for (const [key, at] of given) if (now - at > NAVIGATION_GRACE_MS) dismissActionResult(key);
}

const timeFormat = new Intl.DateTimeFormat("es-MX", { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });

/** An hour alone says nothing to anybody. */
function referenceLine({ status, code, at }: NonNullable<ActionResultOptions["reference"]>) {
  if (status === undefined && !code) return undefined;
  const date = at ? new Date(at) : null;
  return [status === undefined ? null : `HTTP ${status}`, code, date && !Number.isNaN(date.getTime()) ? timeFormat.format(date) : null].filter(Boolean).join(" · ");
}

export function notifyActionResult({ key, type, title, description, reference, action, person }: ActionResultOptions) {
  // Every field goes, even the empty ones: with the same id the manager merges over the notice that is there.
  const notice: Notice = {
    id: key, type, title, description,
    timeout: type === "error" ? ERROR_DURATION_MS : DURATION_MS,
    data: { action, person, reference: type === "error" && reference ? referenceLine(reference) : undefined },
  };
  given.set(key, Date.now());
  if (hosted) toasts.add(notice); else early.set(key, notice);
}
