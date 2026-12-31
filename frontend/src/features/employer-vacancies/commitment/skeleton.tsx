import { Skeleton } from "@/components/ui/skeleton";

export function CommitmentSkeleton() {
  return <div role="status" aria-label="Cargando entrega y plazas" className="flex flex-col gap-4"><Skeleton className="h-34 rounded-2xl" /><div className="@container"><div className="grid gap-4 @3xl:grid-cols-2"><Skeleton className="h-56 rounded-2xl" /><Skeleton className="h-56 rounded-2xl" /></div></div></div>;
}
