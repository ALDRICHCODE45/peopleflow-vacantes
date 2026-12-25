import { Skeleton } from "@/components/ui/skeleton";
import { BottomBar, PortalPage } from "@/features/client-portal/ui/parts";

/** The shape of the group comes first, so nothing jumps when the people arrive. */
export default function PortalGroupLoading() {
  return <PortalPage>
    <span role="status" className="sr-only">Cargando a los candidatos</span>
    <div aria-hidden="true" className="flex min-h-14 flex-none items-center gap-2.5 px-5"><Skeleton className="size-8 rounded-lg" /><Skeleton className="h-4 w-36" /></div>
    <div aria-hidden="true" className="min-h-0 flex-1 overflow-hidden"><div className="mx-auto w-full max-w-[42.5rem] px-5 pt-2">
      <Skeleton className="h-7.5 w-11/12" /><Skeleton className="mt-2 h-7.5 w-3/5" />
      <div className="mt-5 flex gap-3"><Skeleton className="size-8 flex-none rounded-full" /><div className="flex-1"><Skeleton className="h-4" /><Skeleton className="mt-2 h-4 w-4/5" /></div></div>
      <Skeleton className="mt-5.5 h-1 rounded-full" /><Skeleton className="mt-3 h-4 w-48" />
      <Skeleton className="mt-5 h-12 rounded-xl" />
      {[0, 1, 2].map(key => <Skeleton key={key} className="mt-2.5 h-30 rounded-2xl" />)}
    </div></div>
    <BottomBar><Skeleton aria-hidden="true" className="h-13 rounded-2xl" /></BottomBar>
  </PortalPage>;
}
