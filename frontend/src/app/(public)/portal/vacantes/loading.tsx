import { Skeleton } from "@/components/ui/skeleton";
import { PortalPage } from "@/features/client-portal/ui/parts";

export default function PortalVacanciesLoading() {
  return <PortalPage>
    <span role="status" className="sr-only">Cargando tus vacantes</span>
    <div aria-hidden="true" className="mx-auto w-full max-w-280 px-5 sm:px-8"><div className="flex min-h-14 items-center gap-2.5 sm:min-h-18"><Skeleton className="size-8 rounded-lg" /><Skeleton className="h-4 w-36" /></div>
      <Skeleton className="mt-3 h-8 w-48 sm:mt-6" /><Skeleton className="mt-3 h-4 w-64" /><Skeleton className="mt-6 h-32 rounded-3xl sm:h-24" />
      <Skeleton className="mt-10 h-5 w-36" />{[0, 1, 2].map(key => <Skeleton key={key} className="mt-3.5 h-36 rounded-3xl lg:h-26" />)}</div>
  </PortalPage>;
}
