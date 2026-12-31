"use client";
import { useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import type { Avatars } from "pixitoons";
import { cn } from "cn";
import { Check, Dices, PencilLine, X } from "lucide-react";
import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { notifyActionResult } from "@/components/feedback/notify";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { givenName } from "@/features/client-portal/model";
import { reach } from "@/features/clients/reach";
import { useIsMobile } from "@/hooks/use-mobile";
import { accentAvatar } from "@/lib/accent";
import { backToInitialsAction, chooseAvatarAction } from "../actions";
import { EVERYBODY, faceName, GROUPS, recipeOf, type Group } from "../gallery";
import { BACKGROUNDS, colorOf, isBackground, pictureOf, type Background, type Faces, type Mine, type Recipe } from "../model";
import { fit, PARTS, SWATCHES, valuesOf, wordOf, type Piece } from "../pieces";
import { closeWorkshop, drawn, toKeep, workshop } from "../workshop";
import { FacePicture } from "./member-face";

/** What is being chosen. `pick`: a face, null for the initials, undefined when it is a made one. */
export type Draft = { tab: "pick" | "make"; pick: string | null | undefined; background: Background; recipe: Recipe | null };
type Props = { user: { id: string; name: string }; mine: Mine | null; people: Faces["people"]; draft: MutableRefObject<Draft | null>; onSaved: (mine: Mine | null) => void };

const START = "p012", FOCUS = "outline-none focus-visible:pf-focus-outline";
const PILL = `inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium whitespace-nowrap ring-1 ring-border ring-inset transition-colors hover:bg-muted aria-pressed:bg-brand-selected aria-pressed:font-semibold aria-pressed:text-brand-selected-foreground aria-pressed:ring-primary/30 ${FOCUS}`;
const oneOf = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
const same = (a: Recipe | null, b: Recipe | null) => !!a && !!b && Object.keys({ ...a, ...b }).every(piece => a[piece] === b[piece]);
const initialsOf = (name: string) => name.trim().split(/\s+/u).slice(0, 2).map(part => Array.from(part)[0]?.toLocaleUpperCase("es-MX") ?? "").join("");

/** To choose one's own: one of the gallery, or one made by pieces. On a phone it comes from below. */
export function AvatarDialog({ open, onOpenChange, ...props }: Props & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const isMobile = useIsMobile(), busy = useRef(false);
  const body = <Chooser {...props} busy={busy} phone={isMobile} close={() => onOpenChange(false)} />;
  return <Dialog open={open} onOpenChange={next => { if (!busy.current) onOpenChange(next); }}>
    {isMobile
      ? <SheetContent side="bottom" showCloseButton={false} className="h-[calc(100dvh-1.75rem)] gap-0 overflow-clip">{body}</SheetContent>
      : <DialogContent showCloseButton={false} className="flex h-[min(45rem,calc(100dvh-3rem))] flex-col gap-0 overflow-clip p-0 sm:max-w-[58.75rem]">{body}</DialogContent>}
  </Dialog>;
}

function Chooser({ user, mine, people, draft, onSaved, busy, phone, close }: Props & { busy: MutableRefObject<boolean>; phone: boolean; close: () => void }) {
  const [start] = useState<Draft>(() => draft.current ?? { tab: mine && !mine.face ? "make" : "pick", pick: mine ? mine.face ?? undefined : null, background: mine && isBackground(mine.background) ? mine.background : "lilac", recipe: mine?.recipe ?? null });
  const [tab, setTab] = useState(start.tab), [pick, setPick] = useState(start.pick), [background, setBackground] = useState(start.background), [recipe, setRecipe] = useState(start.recipe);
  const [avatars, setAvatars] = useState<Avatars | null>(null), [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0), [shown, setShown] = useState<{ recipe: Recipe; url: string } | null>(null), [saving, setSaving] = useState(false), [refused, setRefused] = useState<string | null>(null), [group, setGroup] = useState<Group>("all");
  const color = colorOf(background), making = tab === "make";

  useEffect(() => { draft.current = { tab, pick, background, recipe }; }, [draft, tab, pick, background, recipe]);
  useEffect(() => closeWorkshop, []);
  useEffect(() => setRefused(null), [tab, pick, background, recipe]);
  useEffect(() => {
    if (!making || avatars) return;
    let live = true;
    setFailed(false);
    workshop().then(ready => { if (!live) return; setAvatars(ready); setRecipe(current => fit(ready, current ?? recipeOf(START)!)); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [making, avatars, attempt]);
  // The one before stays, dimmed, until the new one is drawn: the face never blinks.
  useEffect(() => {
    if (!avatars || !recipe || !making) return;
    let live = true;
    drawn(avatars, recipe, 512).then(url => { if (live) setShown({ recipe, url }); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [avatars, recipe, making]);

  const kept = making && mine?.recipe && same(recipe, mine.recipe) ? pictureOf(mine, user.id) : null;
  // Until another is chosen in the list, the made one is still theirs.
  const src = making ? shown?.url ?? kept : pick ? `/avatares/caras/${pick}.webp` : pick === undefined ? shown?.url ?? (mine && pictureOf(mine, user.id)) : null;
  const drawing = making && !!recipe && !same(shown?.recipe ?? null, recipe) && !kept;
  const changed = making ? !!recipe && !(mine?.recipe && same(recipe, mine.recipe) && background === mine.background) : pick !== undefined && (pick !== (mine ? mine.face : null) || pick !== null && background !== mine?.background);
  const also = !making && pick ? people.find(person => person.user_id !== user.id && person.face === pick) : undefined;

  const surprise = () => { setPick(oneOf(GROUPS.find(({ id }) => id === group)!.faces.filter(face => face !== pick))); setBackground(oneOf(BACKGROUNDS).id); };
  function change(next: Recipe) { if (avatars) setRecipe(fit(avatars, next)); }
  function changeSome() { setRecipe(recipeOf(pick)); setAvatars(null); setTab("make"); }
  function toTab(next: string) {
    // Whoever goes to make one starts from the face they were looking at.
    if (next === "make" && !recipe) setRecipe(recipeOf(pick));
    setTab(next === "make" ? "make" : "pick");
  }

  async function save() {
    if (busy.current) return;
    busy.current = true; setSaving(true); setRefused(null);
    let answer: Awaited<ReturnType<typeof chooseAvatarAction>> | Awaited<ReturnType<typeof backToInitialsAction>>;
    try {
      answer = await reach<Mine | null>(making && recipe ? workshop().then(async ready => { const whole = fit(ready, recipe); return chooseAvatarAction({ background, recipe: whole, picture: await toKeep(ready, whole) }); }) : pick ? chooseAvatarAction({ background, face: pick }) : backToInitialsAction());
    } finally { busy.current = false; setSaving(false); }
    // In the foot, beside the button to try again: a notice of the corner would cover it.
    if (!answer.ok) return setRefused(answer.code === "unauthenticated" ? "No se guardó: tu sesión terminó. Inicia sesión en otra pestaña y vuelve a intentar." : "No se guardó. Revisa tu conexión y vuelve a intentar.");
    draft.current = null; onSaved(answer.data); close();
    notifyActionResult({ key: "avatar", type: "success", title: answer.data ? "Así te ve ahora tu equipo" : "Volviste a tus iniciales" });
  }

  const Title = phone ? SheetTitle : DialogTitle;
  return <Tabs value={tab} onValueChange={toTab} className="min-h-0 flex-1 gap-0">
    <header className="flex flex-none flex-wrap items-center gap-x-3 gap-y-2.5 border-b py-3 pr-3 pl-5 sm:pl-6">
      <Title className="flex-1 text-lg">Elige tu avatar</Title>
      <TabsList className="max-sm:order-last max-sm:mr-2 max-sm:w-full group-data-horizontal/tabs:h-11 sm:group-data-horizontal/tabs:h-10"><TabsTrigger value="pick" disabled={saving} className="px-4">Elegir uno</TabsTrigger><TabsTrigger value="make" disabled={saving} className="px-4">Armar el mío</TabsTrigger></TabsList>
      <DialogClose render={<Button type="button" variant="ghost" size="icon" aria-label="Cerrar" disabled={saving} className="size-11 sm:size-10" />}><X aria-hidden="true" /></DialogClose>
    </header>
    <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[auto_minmax(0,1fr)] sm:grid-cols-[17rem_minmax(0,1fr)] sm:grid-rows-1">
      <section aria-label="Así te ven" className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-x-3.5 border-b px-5 py-3 sm:flex sm:min-h-0 sm:flex-col sm:justify-start sm:overflow-y-auto sm:border-r sm:border-b-0 sm:px-6 sm:pt-6 sm:text-center">
        <span aria-hidden="true" className="relative row-span-2 size-22 shrink-0 sm:size-42 sm:[@media(max-height:44rem)]:size-30">
          {src || drawing ? <FacePicture src={src} color={color} className={cn("transition-[background-color] duration-200 [&_img]:transition-opacity [&_img]:duration-150 motion-reduce:[&_img]:transition-none", drawing && "[&_img]:opacity-55")} />
            : <span className={cn("grid size-full place-items-center rounded-full text-3xl font-semibold sm:text-5xl", accentAvatar)}>{initialsOf(user.name)}</span>}
        </span>
        <p className="self-end text-base leading-snug font-semibold break-words sm:mt-3.5 sm:self-auto sm:text-lg">{user.name}</p>
        <div className="flex gap-2 self-start max-sm:mt-1.5 sm:mt-3 sm:self-auto">{making
          ? <Button type="button" variant="outline" className="h-10 text-primary-text" disabled={!avatars || saving} onClick={() => change({ ...recipeOf(oneOf(EVERYBODY))! })}><Dices aria-hidden="true" data-icon="inline-start" />Otra combinación</Button>
          : recipeOf(pick) ? <Button type="button" variant="outline" className="h-10 text-primary-text" disabled={saving} onClick={changeSome}><PencilLine aria-hidden="true" data-icon="inline-start" />Cambiarle algo</Button>
          : pick === null && <p className="text-sm text-pretty text-muted-foreground max-sm:hidden">Te verán con tus iniciales, como hasta ahora.</p>}
          {/* On a phone the list has no room for it. */}
          {!making && phone && <Button type="button" variant="outline" size={recipeOf(pick) ? "icon" : "default"} aria-label="Sorpréndeme" className={cn("h-10 text-primary-text", recipeOf(pick) && "w-10")} disabled={saving} onClick={surprise}><Dices aria-hidden="true" data-icon={recipeOf(pick) ? undefined : "inline-start"} />{!recipeOf(pick) && "Sorpréndeme"}</Button>}</div>
        <fieldset disabled={saving} className={cn("col-span-2 mt-3 min-w-0 sm:mt-6", !making && pick === null && "pointer-events-none opacity-40")} inert={!making && pick === null}>
          <p id="avatar-color" className="mb-2.5 text-[13px] font-medium text-muted-foreground max-sm:sr-only">Color de fondo</p>
          <RadioGroup aria-labelledby="avatar-color" value={background} onValueChange={value => setBackground(value as Background)} className="flex justify-between gap-1 sm:grid sm:grid-cols-4 sm:justify-center sm:gap-2.5">
            {BACKGROUNDS.map(one => <Radio.Root key={one.id} value={one.id} aria-label={one.name} style={{ backgroundColor: one.color }} className={`relative grid size-9 cursor-pointer place-items-center rounded-full text-[#1a1626] ring-offset-2 ring-offset-popover after:absolute after:-inset-1 data-checked:ring-2 data-checked:ring-primary sm:size-10 ${FOCUS}`}><Radio.Indicator><Check aria-hidden="true" className="size-4.5" strokeWidth={2.6} /></Radio.Indicator></Radio.Root>)}
          </RadioGroup>
        </fieldset>
        <p role="status" className="col-span-2 text-[13px] text-pretty text-muted-foreground not-empty:mt-2.5 sm:not-empty:mt-5">{also && `${also.name ? givenName(also.name) : "Alguien de tu equipo"} también lo usa. Puedes elegirlo igual.`}</p>
      </section>
      <TabsContent value="pick" className="flex min-h-0 flex-col"><Gallery pick={pick} color={color} name={user.name} disabled={saving} group={group} onGroup={setGroup} onPick={setPick} onSurprise={phone ? undefined : surprise} /></TabsContent>
      <TabsContent value="make" className="flex min-h-0 flex-col">
        {failed ? <Notice title="No pudimos abrir el taller" text="Revisa tu conexión. Mientras tanto puedes elegir uno de la lista."><Button type="button" variant="outline" className="h-10" onClick={() => { setAvatars(null); setAttempt(count => count + 1); }}>Reintentar</Button></Notice>
          : !avatars || !recipe ? <Notice title="Preparando el taller…"><Spinner aria-hidden="true" className="size-5 text-muted-foreground" /></Notice>
          : <Maker avatars={avatars} recipe={recipe} color={color} disabled={saving} onChange={change} />}
      </TabsContent>
    </div>
    <footer className="flex flex-none flex-wrap items-center justify-end gap-2.5 border-t px-4 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-3">
      <p role="alert" className="text-sm font-medium text-pretty text-status-danger empty:hidden max-sm:w-full sm:mr-auto sm:max-w-md">{refused}</p>
      <Button type="button" variant="outline" className="h-12 max-sm:flex-1 sm:h-10" disabled={saving} onClick={() => { close(); draft.current = null; }}>Cancelar</Button>
      <Button type="button" className="h-12 max-sm:flex-1 sm:h-10" disabled={!changed || saving || making && failed} aria-busy={saving} onClick={() => void save()}>{saving && <Spinner aria-hidden="true" data-icon="inline-start" />}{saving ? "Guardando…" : "Guardar"}</Button>
    </footer>
  </Tabs>;
}

const Notice = ({ title, text, children }: { title: string; text?: string; children: ReactNode }) => <div role="status" className="grid flex-1 place-content-center justify-items-center gap-3 p-8 text-center"><p className="text-[15px] font-semibold">{title}</p>{text && <p className="max-w-xs text-sm text-pretty text-muted-foreground">{text}</p>}{children}</div>;

const INITIALS = "initials";
function Gallery({ pick, color, name, disabled, group, onGroup, onPick, onSurprise }: { pick: string | null | undefined; color: string; name: string; disabled: boolean; group: Group; onGroup: (group: Group) => void; onPick: (face: string | null) => void; onSurprise?: () => void }) {
  const list = useRef<HTMLDivElement>(null);
  const faces = GROUPS.find(({ id }) => id === group)!.faces;
  // Opens where one's own is, and follows what «Sorpréndeme» finds; what is on screen does not move.
  useEffect(() => { list.current?.querySelector("[data-checked]")?.scrollIntoView?.({ block: "nearest" }); }, [pick]);
  return <>
    <div className="flex flex-none flex-wrap items-center gap-2 px-5 pt-3 pb-2 sm:px-6 sm:pt-4">
      <div role="group" aria-label="Qué se muestra" className="flex flex-wrap gap-2 max-sm:-mx-1 max-sm:gap-1.5 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:px-1 max-sm:py-0.5 max-sm:[scrollbar-width:none]">{GROUPS.map(one => <button key={one.id} type="button" aria-pressed={group === one.id} className={cn(PILL, "max-sm:px-3 max-sm:text-[13px]")} onClick={() => { onGroup(one.id); list.current?.scrollTo?.({ top: 0 }); }}>{one.name}</button>)}</div>
      {onSurprise && <button type="button" disabled={disabled} className={`ml-auto inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2.5 text-sm font-semibold text-primary-text hover:bg-muted ${FOCUS}`} onClick={onSurprise}><Dices aria-hidden="true" className="size-4.5" />Sorpréndeme</button>}
    </div>
    <div ref={list} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-1.5 pb-5 sm:px-6">
      <RadioGroup aria-label="Avatares" disabled={disabled} value={pick === null ? INITIALS : pick ?? ""} onValueChange={value => onPick(value === INITIALS ? null : String(value))} className="grid grid-cols-4 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(4.875rem,1fr))]">
        {[null, ...faces].map(face => <Radio.Root key={face ?? INITIALS} value={face ?? INITIALS} aria-label={face ? faceName(face) : "Mis iniciales"} className={`group relative grid cursor-pointer place-items-center rounded-2xl p-1.5 hover:bg-muted ${FOCUS}`}>
          <span aria-hidden="true" className="aspect-square w-full max-w-16 rounded-full ring-offset-3 ring-offset-popover group-data-checked:ring-2 group-data-checked:ring-primary">{face ? <FacePicture lazy src={`/avatares/caras/${face}.webp`} color={color} /> : <span className={cn("grid size-full place-items-center rounded-full text-xl font-semibold", accentAvatar)}>{initialsOf(name)}</span>}</span>
          <Radio.Indicator className="absolute right-1 bottom-1 grid size-6 place-items-center rounded-full bg-primary text-primary-foreground ring-2 ring-popover"><Check aria-hidden="true" className="size-3.5" strokeWidth={3} /></Radio.Indicator></Radio.Root>)}
      </RadioGroup>
    </div>
  </>;
}

function Maker({ avatars, recipe, color, disabled, onChange }: { avatars: Avatars; recipe: Recipe; color: string; disabled: boolean; onChange: (recipe: Recipe) => void }) {
  const [part, setPart] = useState(PARTS[0].name), list = useRef<HTMLDivElement>(null);
  // Only what has something to choose for this kind of face: the feminine ones have no beard.
  const parts = PARTS.filter(({ pieces }) => pieces.some(piece => valuesOf(avatars, recipe, piece.id).length > 1)), now = parts.find(({ name }) => name === part) ?? parts[0];
  return <>
    <div role="group" aria-label="Qué cambias" className="flex flex-none gap-2 overflow-x-auto px-5 pt-3 pb-2 [scrollbar-width:none] sm:flex-wrap sm:px-6 sm:pt-4">{parts.map(({ name }) => <button key={name} type="button" aria-pressed={now.name === name} className={PILL} onClick={event => { setPart(name); event.currentTarget.scrollIntoView?.({ block: "nearest", inline: "center" }); list.current?.scrollTo?.({ top: 0 }); }}>{name}</button>)}</div>
    <div ref={list} className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-5 pt-2 pb-5 sm:px-6">{now.pieces.map(piece => <PieceChoice key={piece.id} piece={piece.id} name={piece.name} avatars={avatars} recipe={recipe} color={color} disabled={disabled} onChange={value => onChange({ ...recipe, [piece.id]: value })} />)}</div>
  </>;
}

/** The values of a piece, each seen on the avatar that is being made. */
function PieceChoice({ piece, name, avatars, recipe, color, disabled, onChange }: { piece: Piece; name: string; avatars: Avatars; recipe: Recipe; color: string; disabled: boolean; onChange: (value: string | number) => void }) {
  const values = valuesOf(avatars, recipe, piece), swatches = SWATCHES[piece]?.filter(({ value }) => values.includes(value)), [urls, setUrls] = useState<Readonly<Record<string, string>>>({}), title = `avatar-${piece}`;
  const tried = useMemo(() => SWATCHES[piece] ? [] : valuesOf(avatars, recipe, piece).map(value => ({ value, recipe: fit(avatars, { ...recipe, [piece]: value }) })), [avatars, recipe, piece]);
  useEffect(() => {
    let live = true;
    void (async () => {
      // The large one goes first: it is what whoever chooses is looking at.
      if (tried.length) await drawn(avatars, recipe, 512).catch(() => null);
      for (const one of tried) {
        if (!live) return;
        const url = await drawn(avatars, one.recipe, 168).catch(() => null);
        if (live && url) setUrls(current => ({ ...current, [one.value]: url }));
      }
    })();
    return () => { live = false; };
  }, [avatars, recipe, tried]);
  const pick = (text: unknown) => { const value = values.find(one => String(one) === text); if (value !== undefined) onChange(value); };
  return <section><h3 id={title} className="mb-2.5 text-[13px] font-semibold text-muted-foreground">{name}</h3>
    <RadioGroup aria-labelledby={title} disabled={disabled} value={String(recipe[piece])} onValueChange={pick} className={swatches ? "flex flex-wrap gap-3 p-1" : "grid grid-cols-3 gap-2.5 sm:grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))]"}>
      {swatches ? swatches.map(one => <Radio.Root key={one.value} value={one.value} aria-label={one.name} title={one.name} style={{ backgroundColor: one.color, color: one.dark ? "#1a1626" : "#fff" }} className={`grid size-11 cursor-pointer place-items-center rounded-full ring-offset-2 ring-offset-popover not-data-checked:ring-1 not-data-checked:ring-border not-data-checked:ring-offset-0 data-checked:ring-2 data-checked:ring-primary ${FOCUS}`}><Radio.Indicator><Check aria-hidden="true" className="size-4.5" strokeWidth={2.6} /></Radio.Indicator></Radio.Root>)
        : values.map(value => <Radio.Root key={value} value={String(value)} className={`grid cursor-pointer justify-items-center gap-1.5 rounded-2xl p-1.5 pb-2 text-center text-[13px] leading-tight font-medium ring-1 ring-border ring-inset transition-colors hover:bg-muted data-checked:bg-brand-selected data-checked:font-semibold data-checked:text-brand-selected-foreground data-checked:ring-2 data-checked:ring-primary ${FOCUS}`}>
          <span aria-hidden="true" style={{ backgroundColor: color }} className={cn("block aspect-square w-full max-w-24 overflow-clip rounded-xl", !urls[value] && "animate-pulse motion-reduce:animate-none")}>
            {/* eslint-disable-next-line @next/next/no-img-element -- drawn in this browser */}
            {urls[value] && <img src={urls[value]} alt="" draggable={false} className="size-full object-cover" />}</span>
          {wordOf(piece, value)}</Radio.Root>)}
    </RadioGroup></section>;
}
