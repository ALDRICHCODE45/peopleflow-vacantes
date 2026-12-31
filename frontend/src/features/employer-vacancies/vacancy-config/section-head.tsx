import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

export function SectionHead({ title, description, backHref, actions, children }: {
  title: string;
  description: ReactNode;
  backHref: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
      <div className="flex min-w-0 items-start gap-1">
        <Link href={backHref} aria-label="Volver a la configuración"
          className="flex size-11 shrink-0 items-center justify-center rounded-lg outline-none md:hidden focus-visible:pf-focus-outline">
          <ArrowLeft aria-hidden="true" className="size-5" />
        </Link>
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="font-heading text-xl font-semibold tracking-tight">{title}</h2>
          <p className="text-sm text-pretty text-muted-foreground">{description}</p>
          {children}
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  );
}
