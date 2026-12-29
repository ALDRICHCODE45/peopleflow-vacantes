import type { ComponentProps, ReactNode, Ref } from "react";
import Link from "next/link";
import { cn } from "cn";
import { Check, X } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { initials, type Submission } from "../model";

/** The portal's buttons are for thumbs: the product's button, taller, and its label may use two lines. */
export function BigButton({ className, ...props }: ComponentProps<typeof Button>) {
  return <Button className={cn("h-auto min-h-13 rounded-2xl px-4.5 py-2.5 text-base leading-tight font-semibold whitespace-normal motion-safe:active:scale-[.975]", "[&_svg:not([class*='size-'])]:size-5", className)} {...props} />;
}

export function PortalPage({ children, className }: { children: ReactNode; className?: string }) {
  return <main className={cn("pf-portal flex h-dvh flex-col overflow-hidden bg-background text-base", className)}>{children}</main>;
}

/** Whose portal this is, and the way home from anywhere but home. The agency has no logo in the portal yet, so its initial stands in. */
export function AgencyBar({ agency, action, home, className }: { agency: string; action?: ReactNode; home?: boolean; className?: string }) {
  return <header className={cn("flex min-h-14 flex-none items-center gap-2.5 pr-2 pl-5", className)}>
    <span aria-hidden="true" className="grid size-8 flex-none place-items-center rounded-lg bg-foreground text-sm font-semibold text-background">{initials(agency).slice(0, 1)}</span>
    <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{agency}</span>
    {home && <Link href="/portal/vacantes" prefetch={false} className="inline-flex min-h-11 flex-none items-center rounded-xl px-2.5 text-[15px] font-semibold text-primary-text outline-none hover:underline focus-visible:pf-focus-outline underline-offset-4">Tus vacantes</Link>}
    {action}
  </header>;
}

export function PersonAvatar({ name, size = "md", answer, morph, tone = "neutral", className }: {
  name: string; size?: "sm" | "md" | "lg"; answer?: Submission["status"]; morph?: boolean; tone?: "neutral" | "brand"; className?: string;
}) {
  const decided = answer === "approved" || answer === "rejected";
  return <Avatar aria-hidden="true" style={morph ? { viewTransitionName: "pf-portal-avatar" } : undefined}
    className={cn("after:hidden", size === "sm" && "size-8", size === "md" && "size-11", size === "lg" && "size-16", className)}>
    <AvatarFallback className={cn("font-semibold", tone === "brand" ? "bg-brand-selected text-brand-selected-foreground" : "bg-foreground/8 text-foreground", size === "sm" && "text-xs", size === "md" && "text-[15px]", size === "lg" && "text-[21px]")}>{initials(name)}</AvatarFallback>
    {decided && <span className={cn("absolute -right-0.5 -bottom-0.5 grid size-5 place-items-center rounded-full text-card ring-2 ring-card", answer === "approved" ? "bg-status-success" : "bg-muted-foreground")}>
      {answer === "approved" ? <Check className="size-3" strokeWidth={3} /> : <X className="size-3" strokeWidth={3} />}
    </span>}
  </Avatar>;
}

/** What the recruiter wrote, with who wrote it. */
export function RecruiterSays({ text, author, featured, className }: { text: string; author: string; featured?: boolean; className?: string }) {
  return <div className={cn("flex gap-3", featured && "rounded-2xl bg-brand-wash p-4 ring-1 ring-brand-selected-edge/40", className)}>
    <PersonAvatar name={author.split(",")[0] ?? author} size="sm" tone="brand" />
    <blockquote className="min-w-0 flex-1">
      <p className={cn("text-pretty break-words whitespace-pre-line", featured ? "text-lg leading-[1.45] font-medium tracking-[-0.005em]" : "leading-normal")}>{text}</p>
      <footer className={cn("text-sm text-muted-foreground", featured ? "mt-2" : "mt-1")}>{author}</footer>
    </blockquote>
  </div>;
}

export function Verdict({ status }: { status: Submission["status"] }) {
  const yes = status === "approved";
  return <span className={cn("inline-flex items-center gap-1.5 text-[13px] leading-snug font-semibold", yes ? "text-status-success" : "text-muted-foreground")}>
    {yes ? <Check aria-hidden="true" className="size-[15px]" strokeWidth={2.4} /> : <X aria-hidden="true" className="size-[15px]" strokeWidth={2.4} />}{yes ? "Te interesa" : "No avanza"}
  </span>;
}

/** The check that draws itself once an answer is in. */
export function DrawnMark({ yes, large }: { yes: boolean; large?: boolean }) {
  return <span aria-hidden="true" className={cn("pf-portal-check relative grid flex-none place-items-center rounded-full text-card", large ? "size-13" : "size-8", yes ? "pf-portal-ring bg-status-success" : "bg-muted-foreground")}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className={large ? "size-7" : "size-[18px]"}>
      {yes ? <path d="M20 6 9 17l-5-5" /> : <path d="M18 6 6 18M6 6l12 12" />}
    </svg>
  </span>;
}

/** One message in the middle and one thing to do: entering, an expired link, a candidate who is no longer there. */
export function Notice({ icon, title, children, action, headingRef }: { icon: ReactNode; title: string; children: ReactNode; action?: ReactNode; headingRef?: ComponentProps<"h1">["ref"] }) {
  return <div className="flex min-h-0 flex-1 flex-col">
    <div className="mx-auto flex min-h-0 w-full max-w-[42.5rem] flex-1 flex-col overflow-y-auto px-6 pb-6">
      <div className="my-auto flex flex-col items-start">
        <span aria-hidden="true" className="mb-5 [&>svg]:size-6.5 [&>svg]:text-brand-selected-foreground">{icon}</span>
        <h1 ref={headingRef} tabIndex={-1} className="text-[28px] leading-[1.15] font-semibold tracking-tight text-balance break-words outline-none">{title}</h1>
        <div className="mt-2.5 flex flex-col gap-2.5 text-pretty text-muted-foreground">{children}</div>
      </div>
    </div>
    {action && <BottomBar>{action}</BottomBar>}
  </div>;
}

export function NoticeIcon({ children }: { children: ReactNode }) {
  return <span className="grid size-14 place-items-center rounded-2xl bg-brand-selected [&>svg]:size-6.5 [&>svg]:text-brand-selected-foreground">{children}</span>;
}

export function BottomBar({ children, className, ref }: { children: ReactNode; className?: string; ref?: Ref<HTMLDivElement> }) {
  return <div ref={ref} className={cn("pf-portal-bar z-10 flex-none border-t border-border bg-card px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]", className)}>
    <div className="mx-auto w-full max-w-[40rem]">{children}</div>
  </div>;
}
