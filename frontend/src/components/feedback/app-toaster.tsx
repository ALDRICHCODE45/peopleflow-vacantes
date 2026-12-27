"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Toast, type ToastObject } from "@base-ui/react/toast";
import { cn } from "cn";
import { Check, Info, TriangleAlert, X } from "lucide-react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { initials } from "@/lib/initials";
import { connectToastHost, dismissStaleResults, DURATION_MS, toasts, type ToastData, type ToastType } from "./notify";
import { useToastPlacement } from "./use-toast-placement";
import styles from "./app-toaster.module.css";

/** One app-wide host. Notifications are emitted only by confirmed user outcomes. */
export function AppToaster() {
  const pathname = usePathname();
  const previous = useRef(pathname);
  // After the effect of the provider, that subscribes to the manager.
  useEffect(connectToastHost, []);
  // Only a real pathname change clears; results announced with that navigation keep their grace window (see notify.ts).
  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    dismissStaleResults();
  }, [pathname]);
  return <Toast.Provider toastManager={toasts} timeout={DURATION_MS} limit={3}><Host /></Toast.Provider>;
}

function Host() {
  const placement = useToastPlacement();
  const { toasts: shown } = Toast.useToastManager<ToastData>();
  return <Toast.Portal>
    <Toast.Viewport data-pf-toaster="" aria-label="Avisos" className={styles.viewport} style={placement}>
      {shown.map(toast => <Notice key={toast.id} toast={toast} />)}
    </Toast.Viewport>
  </Toast.Portal>;
}

/**
 * A notice is a group of the page and not a dialog: it takes nobody's place, and whoever looks for the open dialog must
 * not find it. Focus gets in with F6 or Tab, and Escape closes it.
 */
function Notice({ toast }: { toast: ToastObject<ToastData> }) {
  const { action, person, reference } = toast.data ?? {};
  // With nothing else to say, its action goes on the same line.
  const brief = !toast.description && !reference;
  return <Toast.Root toast={toast} role="group" aria-modal={undefined} data-pf-toast="" className={styles.toast} swipeDirection={["down", "right", "left"]}>
    <Toast.Content className={styles.card}>
      <Mark key={`${toast.type}-${toast.updateKey}`} type={toast.type as ToastType} person={person} />
      <div className={cn("min-w-0 flex-1", brief && "flex min-h-9 flex-wrap items-center gap-x-3 gap-y-2")}>
        <Toast.Title render={<p />} className={cn("text-sm leading-5 font-semibold text-pretty wrap-anywhere", brief ? "min-w-32 flex-1" : "pt-0.5")} />
        <Toast.Description className="mt-0.5 text-sm leading-5 text-pretty wrap-anywhere text-muted-foreground" />
        {reference && <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">{reference}</p>}
        {action && <Shortcut key={toast.updateKey} action={action} onDone={() => toasts.close(toast.id)} className={cn(!brief && "mt-3")} />}
      </div>
      {/* Base UI hides it from assistive technology until the pile opens; here nothing is ever piled. */}
      <Toast.Close aria-label="Cerrar aviso" aria-hidden={undefined} render={<Button type="button" variant="ghost" size="icon" className="-mt-0.5 -mr-1 size-9 shrink-0 text-muted-foreground pointer-coarse:-mt-1.5 pointer-coarse:-mr-2 pointer-coarse:size-11" />}><X aria-hidden="true" /></Toast.Close>
    </Toast.Content>
  </Toast.Root>;
}

function Shortcut({ action, onDone, className }: { action: NonNullable<ToastData["action"]>; onDone: () => void; className?: string }) {
  const [busy, setBusy] = useState(false);
  // Gone means that the notice already says something else, or was closed: then there is nothing left to close.
  const here = useRef(false);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  function run() {
    const work = action.onClick();
    if (!(work instanceof Promise)) return onDone();
    setBusy(true);
    void work.catch(() => undefined).then(() => { if (here.current) onDone(); });
  }
  return <Button type="button" variant="outline" disabled={busy} aria-busy={busy} className={cn("h-auto min-h-9 max-w-full px-3.5 py-1.5 font-semibold whitespace-normal pointer-coarse:min-h-11", className)} onClick={run}>{busy && <Spinner role="presentation" aria-label={undefined} aria-hidden="true" />}{action.title}</Button>;
}

/** What kind of notice it is: an icon in its colour, or the person with that icon as a badge. */
function Mark({ type, person }: { type: ToastType; person?: string }) {
  const icon = type === "success" ? <Check aria-hidden="true" className={styles.check} />
    : type === "info" ? <Info aria-hidden="true" /> : <TriangleAlert aria-hidden="true" />;
  if (!person) return <span data-type={type} className={cn(styles.mark, "flex size-9 shrink-0 items-center justify-center rounded-full [&_svg]:size-[18px]")}>{icon}</span>;
  return <span className="relative shrink-0"><Avatar className="size-9"><AvatarFallback className="bg-primary/10 text-[13px] font-medium text-primary-text">{initials(person)}</AvatarFallback></Avatar>
    <span data-type={type} className={cn(styles.mark, styles.badge, "absolute -right-1 -bottom-1 flex size-[18px] items-center justify-center rounded-full [&_svg]:size-3")}>{icon}</span></span>;
}
