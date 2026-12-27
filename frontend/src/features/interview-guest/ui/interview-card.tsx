import type { ReactNode } from "react";
import { CalendarDays, MapPin, Phone, User, Video } from "lucide-react";
import type { Interview } from "../model";
import { company, duration, ends, fullDay, hour, isCandidate, where } from "../words";

const ICONS = { video: Video, in_person: MapPin, phone: Phone } as const;

function Row({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return <li className="flex gap-3 py-3.5 not-first:border-t not-first:border-border [&>svg]:mt-0.5 [&>svg]:size-5 [&>svg]:flex-none [&>svg]:text-muted-foreground">
    {icon}<div className="min-w-0 flex-1"><p className="leading-snug font-semibold break-words">{title}</p>{children}</div>
  </li>;
}

/** When, how and with whom. The place is something to press: a link, a map. */
export function InterviewCard({ interview, bare }: { interview: Interview; bare?: boolean }) {
  const place = where(interview), Icon = ICONS[interview.mode as keyof typeof ICONS] ?? Video, people = company(interview);
  return <ul className="mt-5.5 rounded-2xl bg-card px-4 ring-1 ring-border">
    <Row icon={<CalendarDays aria-hidden="true" />} title={fullDay(interview)}>
      <p className="mt-0.5 text-sm text-muted-foreground">{duration(interview.duration_minutes)}, hasta las {hour(ends(interview))}</p>
      <p className="text-sm text-muted-foreground">Hora del centro de México</p>
    </Row>
    {!bare && <Row icon={<Icon aria-hidden="true" />} title={place.label}>
      {place.detail && (place.href
        ? <a href={place.href} target="_blank" rel="noreferrer noopener" className="-my-1 inline-flex min-h-11 items-center rounded-md text-[15px] font-medium [overflow-wrap:anywhere] text-primary-text underline underline-offset-4 outline-none focus-visible:pf-focus-outline">{place.detail}</a>
        : <p className="mt-0.5 text-sm break-words whitespace-pre-line text-muted-foreground">{place.detail}</p>)}
    </Row>}
    {!bare && people && <Row icon={<User aria-hidden="true" />} title={people}>
      <p className="mt-0.5 text-sm text-muted-foreground">{isCandidate(interview) ? "Contigo en la entrevista" : "También en la entrevista"}</p>
    </Row>}
  </ul>;
}
