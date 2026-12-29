import { many, type VacancyDetail } from "../vacancies";

/** The days of each part, told without blaming: they always add up to what the vacancy has taken. */
export function VacancyTimes({ times: { ours, yours }, over }: { times: NonNullable<VacancyDetail["times"]>; over: boolean }) {
  const total = ours + yours;
  if (total === 0) return null;
  return <section aria-labelledby="portal-times" className="rounded-3xl bg-card px-5 py-5 ring-1 ring-border sm:px-6">
    <h2 id="portal-times" className="text-[17px] leading-snug font-semibold">{over ? "Tardó" : "Llevamos"} {many(total, "día", "días")}</h2>
    <p className="mt-0.5 text-[15px] leading-snug text-pretty text-muted-foreground">Contamos los días en que cada quien tenía algo pendiente.</p>
    <div aria-hidden="true" className="mt-4.5 mb-3 flex h-3.5 gap-1 [&>i]:rounded-[5px]">{ours > 0 && <i className="bg-muted-foreground/45" style={{ flexGrow: ours }} />}{yours > 0 && <i className="bg-primary" style={{ flexGrow: yours }} />}</div>
    <ul className="flex flex-wrap gap-x-7 gap-y-1.5 text-[15px] [&_i]:size-3 [&_i]:flex-none [&_i]:rounded-[4px] [&>li]:flex [&>li]:items-center [&>li]:gap-2">
      <li><i aria-hidden="true" className="bg-muted-foreground/45" /><span><b className="font-semibold tabular-nums">{many(ours, "día", "días")}</b> buscando y revisando</span></li>
      <li><i aria-hidden="true" className="bg-primary" /><span><b className="font-semibold tabular-nums">{many(yours, "día", "días")}</b> esperando tu respuesta</span></li>
    </ul></section>;
}
