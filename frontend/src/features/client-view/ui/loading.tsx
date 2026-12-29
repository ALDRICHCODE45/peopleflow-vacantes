import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function ClientViewSkeleton() {
  return <section aria-busy="true" aria-label="Lo que ve tu cliente" className="flex flex-col gap-6">
    <span role="status" className="sr-only">Cargando configuración del portal</span>
    <div aria-hidden="true" className="flex flex-col gap-2"><Skeleton className="h-5 w-40" /><Skeleton className="h-4 w-72 max-w-full" /></div>
    <Card aria-hidden="true" className="gap-0 divide-y divide-border py-0">{[0, 1, 2].map(row => <div key={row} className="flex items-center gap-4 px-5 py-4"><Skeleton className="size-8 shrink-0 rounded-full" /><div className="flex min-w-0 flex-1 flex-col gap-2"><Skeleton className="h-4 w-32 max-w-full" /><Skeleton className="h-3.5 w-48 max-w-full" /></div><Skeleton className="h-10 w-14 rounded-full" /></div>)}</Card>
    <div aria-hidden="true" className="flex flex-col gap-2"><Skeleton className="h-5 w-32" /><Skeleton className="h-4 w-80 max-w-full" /></div>
    <Card aria-hidden="true" className="gap-0 divide-y divide-border py-0">{[0, 1, 2, 3, 4].map(row => <div key={row} className="flex items-center gap-4 px-5 py-4"><Skeleton className="size-11 shrink-0 rounded-xl" /><div className="flex min-w-0 flex-1 flex-col gap-2"><Skeleton className="h-4 w-48 max-w-full" /><Skeleton className="h-3.5 w-64 max-w-full" /></div><Skeleton className="h-10 w-14 rounded-full" /></div>)}</Card>
  </section>;
}
