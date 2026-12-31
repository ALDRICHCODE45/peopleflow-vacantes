import { Skeleton } from "@/components/ui/skeleton";

export function TeamSkeleton() {
  return <div aria-busy="true" className="flex flex-col gap-5"><span role="status" className="sr-only">Cargando equipo y movimientos</span>
    <div aria-hidden="true" className="flex flex-col gap-5">
      <Skeleton className="h-9 w-64 max-w-full" />
      <ul className="flex flex-col gap-5">{[0, 1].map(index => <li key={index} className="flex items-start gap-3"><Skeleton className="size-10 shrink-0 rounded-full" /><div className="flex flex-1 flex-col gap-2"><Skeleton className="h-5 w-28" /><Skeleton className="h-4 w-20" /></div><Skeleton className="size-11" /></li>)}</ul>
      <Skeleton className="h-11 w-40" />
      <Skeleton className="h-11 w-40" />
    </div>
  </div>;
}
