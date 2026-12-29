"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { cn } from "cn";
import { ChevronLeft, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { failureText, fetchGroup, openSubmission, sendAnswer, sendQuestion, type Decision } from "../api";
import { sentence, when } from "../dates";
import type { Mine } from "../interviews";
import { givenName, nextWaiting, visible, type Batch, type Group, type Me, type Submission } from "../model";
import { viewOf, type View } from "../view";
import { AccessSheet, AskSheet, RejectSheet, type Rejection } from "./sheets";
import { CandidateView, DecisionBar, type BarState } from "./candidate-view";
import { CvSheet } from "./cv-sheet";
import { DoneView } from "./done-view";
import { GroupView } from "./group-view";
import { buzz, useWide, useZone } from "./hooks";
import { DeclineSheet, InterviewItem, MyInterviews } from "./my-interviews";
import { AgencyBar, BigButton, BottomBar, Notice, NoticeIcon, PersonAvatar, PortalPage } from "./parts";
import { useMine } from "./use-mine";

const IDLE: BarState = { busy: null, error: null, changing: false, beaten: false };
const NO_REJECTION: Rejection = { reason: null, comment: "" };
const NONE: Mine[] = [];
type SheetName = "reject" | "ask" | "cv" | "access" | null;

/** `others` counts the other groups of this contact; `pending` those that still wait for an answer. */
export function PortalApp({ initial, me, start, interviews = NONE, others = 0, pending = 0 }: { initial: Group; me: Me; start: View; interviews?: Mine[]; others?: number; pending?: number }) {
  const [group, setGroup] = useState(initial);
  const [view, setView] = useState<View>(start);
  const [morph, setMorph] = useState<string | undefined>(start.page === "candidate" ? start.id : undefined);
  const [bars, setBars] = useState<Record<string, BarState>>({});
  const [failed, setFailed] = useState<Record<string, Decision>>({});
  const [rejections, setRejections] = useState<Record<string, Rejection>>({});
  const [questions, setQuestions] = useState<Record<string, string>>({});
  const [asking, setAsking] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const [sheet, setSheet] = useState<SheetName>(null);
  const [said, setSaid] = useState("");
  const wide = useWide();
  const zone = useZone();
  const groupHeading = useRef<HTMLHeadingElement>(null);
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const groupScroller = useRef<HTMLDivElement>(null);
  const detailScroller = useRef<HTMLDivElement>(null);
  const groupScroll = useRef(0);
  const current = useRef({ view, items: group.items });
  current.current = { view, items: group.items };

  const items = group.items;
  const people = visible(items);
  // Side by side there is always somebody open: the next one to answer, or the first.
  const shownId = view.page === "candidate" ? view.id : view.page === "group" && wide ? (nextWaiting(items) ?? people[0])?.id : undefined;
  const item = items.find(entry => entry.id === shownId);
  const bar = (item && bars[item.id]) ?? IDLE;

  const patchBar = useCallback((id: string, next: Partial<BarState>) => setBars(all => ({ ...all, [id]: { ...(all[id] ?? IDLE), ...next } })), []);
  const patchItem = useCallback((next: Submission) => setGroup(old => ({ ...old, items: old.items.map(entry => entry.id === next.id ? next : entry) })), []);
  const patchBatch = useCallback((batch: Batch) => setGroup(old => ({ ...old, batch })), []);
  const expired = useCallback(() => window.location.assign("/portal"), []);
  const mine = useMine(interviews, expired), [declining, setDeclining] = useState<Mine | null>(null);
  const refresh = useCallback(async () => {
    const result = await fetchGroup(initial.batch.id);
    if (result.ok) setGroup(result.data);
    else if (result.code === "unauthenticated") expired();
  }, [initial.batch.id, expired]);

  /** Changes page: the new one slides from its side, the avatar travels, and reading starts at the top. */
  const show = useCallback((next: View, direction: "forward" | "back", still = false) => {
    const paint = () => {
      flushSync(() => setView(next));
      if (next.page === "group") {
        if (groupScroller.current) groupScroller.current.scrollTop = groupScroll.current;
      } else detailScroller.current?.scrollTo(0, 0);
      (next.page === "group" ? groupHeading : detailHeading).current?.focus({ preventScroll: true });
    };
    if (current.current.view.page === "group" && groupScroller.current) groupScroll.current = groupScroller.current.scrollTop;
    if (next.page === "candidate") flushSync(() => setMorph(next.id));
    if (still || !document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches || window.matchMedia("(min-width: 1024px)").matches) return paint();
    document.documentElement.dataset.portalDir = direction;
    document.startViewTransition(paint).finished.finally(() => { delete document.documentElement.dataset.portalDir; });
  }, []);

  /** From the group a page is added to the history; from one candidate to the next it is replaced: back is the group. */
  const go = useCallback((next: View, direction: "forward" | "back" = "forward") => {
    const { view: from } = current.current;
    const search = next.page === "candidate" ? `?c=${next.id}` : next.page === "done" ? "?fin=1" : "";
    const url = `${window.location.pathname}${search}`;
    if (from.page === "group") window.history.pushState({ pfInside: true }, "", url);
    else window.history.replaceState({ pfInside: (window.history.state as { pfInside?: boolean } | null)?.pfInside ?? false }, "", url);
    show(next, direction);
  }, [show]);

  const back = () => {
    if ((window.history.state as { pfInside?: boolean } | null)?.pfInside) window.history.back();
    else go({ page: "group" }, "back");
  };

  useEffect(() => {
    const here = () => { const search = new URLSearchParams(window.location.search); return viewOf({ c: search.get("c"), fin: search.get("fin") }, current.current.items); };
    // On a slow phone somebody may go back before the page listens: then the address already says another place.
    const now = here(), { view: painted } = current.current;
    if (JSON.stringify(now) !== JSON.stringify(painted)) queueMicrotask(() => show(now, "back", true));
    const onPop = (event: PopStateEvent) => {
      const next = here();
      setSheet(null);
      // The browser may already have animated the gesture; doing it twice looks broken.
      show(next, next.page === "group" ? "back" : "forward", (event as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [show]);

  // Someone else may answer, or the recruiter withdraw a person, while this page waits in a pocket.
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh]);

  // When the ten minutes of an answer end, the page stops offering to change it.
  const closes = items.filter(entry => entry.can_change && entry.effective_at).map(entry => entry.effective_at as string).sort()[0];
  useEffect(() => {
    if (!closes) return;
    const wait = new Date(closes).getTime() - Date.now() + 1000;
    const timer = setTimeout(() => void refresh(), Math.min(Math.max(wait, 5000), 11 * 60 * 1000));
    return () => clearTimeout(timer);
  }, [closes, refresh]);

  // Opening a person tells the recruiter they were seen, and brings their latest state.
  useEffect(() => {
    if (!shownId) return;
    let live = true;
    void openSubmission(shownId).then(result => {
      if (!live) return;
      if (result.ok) patchItem(result.data);
      else if (result.code === "unauthenticated") expired();
    });
    return () => { live = false; };
  }, [shownId, patchItem, expired]);

  const decide = async (target: Submission, decision: Decision) => {
    const name = givenName(target.candidate_name);
    patchBar(target.id, { busy: decision.decision, error: null, beaten: false });
    const result = await sendAnswer(target.id, decision);
    if (result.ok) {
      buzz(decision.decision === "approved" ? 12 : 8);
      patchItem(result.data);
      patchBar(target.id, IDLE);
      setRejections(all => ({ ...all, [target.id]: NO_REJECTION }));
      setSaid(decision.decision === "approved" ? `Te interesa ${name}` : `${name} no avanza`);
      return;
    }
    if (result.code === "unauthenticated") return expired();
    if (["already_decided", "answer_final", "submission_withdrawn", "forbidden", "not_found"].includes(result.code)) {
      await refresh();
      patchBar(target.id, { ...IDLE, beaten: result.code === "already_decided" });
      return;
    }
    setFailed(all => ({ ...all, [target.id]: decision }));
    patchBar(target.id, { busy: null, error: failureText(result.code, "tu respuesta") });
  };

  const ask = async (target: Submission) => {
    setAsking({ busy: true, error: null });
    const result = await sendQuestion(target.id, (questions[target.id] ?? "").trim());
    if (result.ok) {
      patchItem(result.data);
      setQuestions(all => ({ ...all, [target.id]: "" }));
      setAsking({ busy: false, error: null });
      setSheet(null);
      setSaid(`Pregunta enviada a ${givenName(target.recruiter_name)}`);
      requestAnimationFrame(() => detailScroller.current?.querySelector("ol li:last-child")?.scrollIntoView({ block: "center", behavior: "smooth" }));
      return;
    }
    if (result.code === "unauthenticated") return expired();
    if (result.code === "submission_withdrawn") { setAsking({ busy: false, error: null }); setSheet(null); return void refresh(); }
    setAsking({ busy: false, error: failureText(result.code, "tu pregunta") });
  };

  const theirs = item && mine.items.find(entry => entry.submission_id === item.id);
  const upcoming = item ? nextWaiting(items, item.id) : undefined;
  const single = people.length === 1;
  const accessButton = <Button variant="ghost" aria-label={`Tu acceso: ${me.contact_name}`} onClick={() => setSheet("access")} className="size-11 rounded-xl"><PersonAvatar name={me.contact_name} size="sm" /></Button>;
  const sheets = <>
    <DeclineSheet item={declining} state={mine} onClose={() => setDeclining(null)} />
    <AccessSheet open={sheet === "access"} onClose={() => setSheet(null)} name={me.contact_name} agency={me.agency_name} others={others} />
    {item && <>
      <RejectSheet open={sheet === "reject"} onClose={() => setSheet(null)} name={givenName(item.candidate_name)} recruiter={givenName(item.recruiter_name)} draft={rejections[item.id] ?? NO_REJECTION}
        onDraft={next => setRejections(all => ({ ...all, [item.id]: next }))}
        onSend={() => { const draft = rejections[item.id]; setSheet(null); if (draft?.reason) void decide(item, { decision: "rejected", reason_code: draft.reason, comment: draft.comment.trim() || null }); }} />
      <AskSheet open={sheet === "ask"} onClose={() => { if (!asking.busy) { setSheet(null); setAsking({ busy: false, error: null }); } }} recruiter={givenName(item.recruiter_name)} about={item.candidate_name}
        draft={questions[item.id] ?? ""} onDraft={next => { setQuestions(all => ({ ...all, [item.id]: next })); if (asking.error) setAsking({ busy: false, error: null }); }} busy={asking.busy} error={asking.error} onSend={() => void ask(item)} />
      {item.has_cv && <CvSheet open={sheet === "cv"} onClose={() => setSheet(null)} submission={item.id} name={givenName(item.candidate_name)} />}
    </>}
    <p role="status" className="sr-only">{said}</p>
  </>;

  if (people.length === 0) return <PortalPage>
    <AgencyBar home agency={me.agency_name} action={accessButton} />
    <Notice icon={<NoticeIcon><Lock /></NoticeIcon>} title="Esta propuesta ya no está disponible"><p>{givenName(group.batch.recruiter_name)} la retiró. Si tiene a alguien más para ti, te escribe por correo.</p></Notice>
    {sheets}
  </PortalPage>;

  const inDetail = view.page !== "group";
  return <PortalPage className="lg:grid lg:grid-cols-[25rem_minmax(0,1fr)]">
    <section aria-label="El grupo" className={cn("min-h-0 flex-1 flex-col lg:flex lg:border-r lg:border-border", inDetail ? "hidden" : "flex")}>
      <AgencyBar home agency={me.agency_name} action={accessButton} />
      <div ref={groupScroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <MyInterviews state={mine} onDecline={setDeclining} className="mx-auto w-full max-w-[42.5rem] px-5 pt-2 pb-7"
          open={entry => people.some(person => person.id === entry.submission_id) ? { onClick: () => go({ page: "candidate", id: entry.submission_id! }) } : entry.batch_id && entry.submission_id ? { href: `/portal/envios/${entry.batch_id}?c=${entry.submission_id}` } : null} />
        <GroupView batch={group.batch} items={items} current={wide ? item?.id : undefined} morph={wide ? undefined : morph} onOpen={id => go({ page: "candidate", id })} headingRef={groupHeading} />
      </div>
      <BottomBar className="lg:hidden">{(() => {
        const next = nextWaiting(items);
        if (!next) return <BigButton className="w-full" onClick={() => go({ page: "done" })}>Ver mis respuestas</BigButton>;
        return <BigButton className="w-full" onClick={() => go({ page: "candidate", id: next.id })}>{people.some(entry => entry.status !== "sent") ? "Seguir" : "Empezar"} con {givenName(next.candidate_name)}</BigButton>;
      })()}</BottomBar>
    </section>

    <section aria-label={view.page === "done" ? "Tus respuestas" : "El candidato"} className={cn("min-h-0 min-w-0 flex-1 flex-col lg:flex lg:bg-card", inDetail ? "flex" : "hidden")}>
      {view.page === "done"
        ? <><header className="flex min-h-14 flex-none items-center gap-1 px-2 lg:hidden">{!single && <BackButton onClick={back} />}<span className="flex-1" />{accessButton}</header>
            <div ref={detailScroller} className="@container min-h-0 flex-1 overflow-y-auto overscroll-contain"><DoneView batch={group.batch} items={items} me={me} headingRef={detailHeading} onOpen={id => go({ page: "candidate", id }, "back")} onBatch={patchBatch} onExpired={expired} pending={pending} /></div></>
        : item && <Detail key={item.id} item={item} scroller={detailScroller} header={<>
            {!single && <BackButton onClick={back} />}
          </>} position={!single && people.includes(item) ? `${people.indexOf(item) + 1} de ${people.length}` : undefined} trailing={single ? accessButton : undefined}>
            {item.status === "withdrawn"
              ? <Notice headingRef={detailHeading} icon={<NoticeIcon><Lock /></NoticeIcon>} title={`${givenName(item.candidate_name)} ya no está disponible`} action={<BigButton className="w-full" onClick={() => wide ? go({ page: "candidate", id: (nextWaiting(items) ?? people[0]).id }) : back()}>{people.length === 1 ? "Ver al otro candidato" : `Ver a los otros ${people.length}`}</BigButton>}>
                  <p>{sentence(`${givenName(item.recruiter_name)} retiró su propuesta${item.withdrawn_at ? ` ${when(item.withdrawn_at, zone)}` : ""}`)}</p></Notice>
              : <><div ref={detailScroller} data-scroller="" className="@container min-h-0 flex-1 overflow-y-auto overscroll-contain"><CandidateView item={item} interview={theirs && <InterviewItem item={theirs} state={mine} onDecline={setDeclining} />} morph={!wide} headingRef={detailHeading} onCv={() => setSheet("cv")} onAsk={() => setSheet("ask")} /></div>
                  <DecisionBar item={item} state={bar} canDecide={me.can_decide} next={upcoming} single={single}
                    onApprove={() => void decide(item, { decision: "approved" })} onReject={() => setSheet("reject")} onRetry={() => { const again = failed[item.id]; if (again) void decide(item, again); }}
                    onChange={() => patchBar(item.id, { changing: true })} onKeep={() => patchBar(item.id, IDLE)} onAsk={() => setSheet("ask")}
                    onNext={() => { if (upcoming) go({ page: "candidate", id: upcoming.id }); }} onSummary={() => go({ page: "done" })} /></>}
          </Detail>}
    </section>
    {sheets}
  </PortalPage>;
}

const BackButton = ({ onClick }: { onClick: () => void }) => <Button variant="ghost" aria-label="Volver a los candidatos" onClick={onClick} className="size-11 rounded-xl lg:hidden"><ChevronLeft aria-hidden="true" className="size-6" /></Button>;

/** A candidate's frame: once the big name scrolls away, it appears in the bar, so it is always clear who is being judged. */
function Detail({ item, header, position, trailing, scroller, children }: { item: Submission; header: React.ReactNode; position?: string; trailing?: React.ReactNode; scroller: React.RefObject<HTMLDivElement | null>; children: React.ReactNode }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const onScroll = () => setScrolled(element.scrollTop > 72);
    onScroll();
    element.addEventListener("scroll", onScroll, { passive: true });
    return () => element.removeEventListener("scroll", onScroll);
  }, [scroller, item.status]);
  return <>
    <header className={cn("z-10 flex min-h-14 flex-none items-center gap-1 border-b px-2 transition-colors lg:pl-10", scrolled ? "border-border" : "border-transparent")}>
      {header}
      <span aria-hidden="true" className={cn("min-w-0 flex-1 truncate text-[15px] font-semibold transition-[opacity,translate] duration-200 ease-out motion-reduce:transition-none", trailing && "pl-3", scrolled ? "opacity-100" : "translate-y-1.5 opacity-0")}>{item.candidate_name}</span>
      {position && <span className="px-2.5 text-sm text-muted-foreground tabular-nums">{position}</span>}
      {trailing}
    </header>
    {children}
  </>;
}
