import type { CSSProperties } from "react";
import { cn } from "cn";
import { formatCommitmentDate } from "../delivery-config/date-field";
import { lineOf } from "./dates";

const short = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("es-MX", { day: "numeric", month: "short", timeZone: "UTC" }).replace(".", "");
const place = (wide: number, narrow: number) => ({ "--w": `${wide}%`, "--n": `${narrow}%` }) as CSSProperties;
/** At its place of the line; the label hangs from it without ever leaving the card. */
const AT = "left-(--n) @2xl:left-(--w)", LABEL = "-translate-x-(--n) @2xl:-translate-x-(--w)";

/** The dates of the vacancy where they fall, with today among them. It reads what is written, saved or not. */
export function Timeline({ today, requested, delivery, close, left }: { today: string; requested: string | null; delivery: string | null; close: string | null; left: { text: string; late: boolean } | null }) {
  const line = lineOf(today, [{ label: "Te la pidieron", date: requested }, { label: "Entregas", date: delivery }, { label: "Se cierra", date: close }]);
  if (!line) return <p className="rounded-2xl bg-card px-5 py-4 text-sm text-muted-foreground ring-1 ring-border">Todavía no hay fechas. Al ponerlas verás aquí cuánto falta.</p>;
  return <section aria-label="Fechas de la vacante" className="@container rounded-2xl bg-card px-6 pt-5 pb-4 ring-1 ring-border">
    <ol className="relative h-24">
      <li aria-hidden="true" className="absolute inset-x-0 top-12 h-1 -translate-y-1/2 rounded-full bg-muted"><span style={place(line.today, line.todayNarrow)} className="block h-full w-(--n) rounded-full bg-primary @2xl:w-(--w)" /></li>
      {line.moments.map(({ date, labels, at, atNarrow }) => <li key={date} style={place(at, atNarrow)} className={cn("absolute top-0", AT)}>
        <span className={cn("block w-max max-w-32 leading-tight", at > 90 && "text-right", LABEL)}>
          <time dateTime={date} className="block text-sm font-semibold"><span className="sr-only">{formatCommitmentDate(date)}</span><span aria-hidden="true">{short(date)}</span></time>
          <span className="block text-[13px] text-muted-foreground">{labels.join(" y ").replace(/ y (\p{Lu})/gu, (_, first: string) => ` y ${first.toLowerCase()}`)}</span></span>
        <span aria-hidden="true" className="absolute top-12 size-4 -translate-1/2 rounded-full border-3 border-primary bg-card" />
      </li>)}
      <li style={place(line.today, line.todayNarrow)} className={cn("absolute top-12", AT)}>
        <span aria-hidden="true" className="absolute size-3 -translate-1/2 rounded-full bg-foreground ring-3 ring-card" />
        <span className={cn("block w-max pt-3 leading-tight", LABEL)}><span className="block text-sm font-semibold">Hoy</span>{left && <span className={cn("block text-[13px]", left.late ? "text-status-danger" : "text-muted-foreground")}>{left.text}</span>}</span>
      </li>
    </ol>
  </section>;
}
