"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { dismissActionResult, notifyActionResult } from "@/components/feedback/notify";
import { LayoutGrid, ListRestart } from "lucide-react";
import { ConfirmActionDialog } from "@/components/feedback/confirm-action-dialog";
import { Button } from "@/components/ui/button";
import { FieldDescription, FieldError } from "@/components/ui/field";
import { ChoiceList } from "@/components/ui/choice-list";
import type { PublicJobItem } from "@/features/jobs/types";
import type { MappedFieldError } from "../../editor-state";
import { AREA_DESCRIPTION_MAX, AREA_ITEMS_MAX, areaSource, type AreaSource, type SiteBlockV2 } from "../../model";
import { addAreaItem, deriveSiteAreas, toManualAreas, toVacancyAreas } from "../../public/site-areas";
import { fieldMessage, TextField } from "./fields";
import { ItemList } from "./item-list";
import { AreaLookFields, areaLabel, AreaOverrides } from "./v2-fields";

type Areas = Extract<SiteBlockV2, { type: "areas" }>;
type Content = Areas["content"];
type Item = NonNullable<Content["items"]>[number];

/** What the areas controls need from the editor: the published vacancies (as the preview
 * shows them) and the draft's current block, so «Deshacer» restores into the latest content
 * even after the form unmounted. Without a provider: no published vacancy, local content. */
export type AreaEditor = { jobs: readonly PublicJobItem[]; current?: (id: string) => SiteBlockV2 | undefined };
export const AreaEditorContext = createContext<AreaEditor>({ jobs: [] });
const UNDO_TOAST = "company-site-area-removed";
const many = (count: number, one: string, other: string) => `${count} ${count === 1 ? one : other}`;
const LIST_MESSAGES: Partial<Record<string, string>> = {
  too_long: `Puedes tener hasta ${AREA_ITEMS_MAX} áreas.`,
  not_allowed: "Las áreas manuales solo se guardan con «Ingresarlas manualmente».",
};

/** «Tus áreas»: the manual list, in the existing accordion (area, icon or photo, description). */
function ManualAreas({ block, fieldErrors, reveal, onChange, onRestore, latest }: { block: Areas; fieldErrors: MappedFieldError[]; reveal?: { item: number; nonce: number } | null; onChange: (items: Item[]) => void; onRestore: (content: Content) => void; latest: () => Content }) {
  const { current } = useContext(AreaEditorContext);
  const items = block.content.items ?? [];
  // «Quitar área» asks nothing: «Deshacer» brings it back, description included, at its place. It
  // restores into the section as it is now (never an older copy) and only while it still has its
  // manual list: after a source change (which also dismisses the toast) or when the area is back
  // or the list is full, it does nothing; it never changes the source.
  function removed(item: Item, index: number) {
    notifyActionResult({ key: UNDO_TOAST, type: "success", title: "Área quitada", description: `${areaLabel(item.key)} ya no está en tu lista.`, action: { title: "Deshacer", onClick: () => {
      const now = current ? current(block.id) : { ...block, content: latest() };
      if (now?.type !== "areas" || areaSource(now.content) !== "manual") return;
      const list = now.content.items ?? [];
      if (list.length >= AREA_ITEMS_MAX || list.some(entry => entry.key === item.key)) return;
      onRestore({ ...now.content, items: [...list.slice(0, index), item, ...list.slice(index)] });
    } } });
  }
  const listError = fieldErrors.find(error => error.blockId === block.id && error.field === "content.items");
  const error = (path: string) => {
    const field = `content.items${path}`;
    const duplicate = /^\[(\d+)\]\.key$/.exec(path);
    if (duplicate && fieldErrors.some(entry => entry.blockId === block.id && entry.field === field && entry.code === "duplicate")) {
      return `${areaLabel(items[Number(duplicate[1])]?.key ?? "")} ya está en tu lista. Elige otra área.`;
    }
    return fieldMessage(fieldErrors, block.id, field);
  };
  return <div className="flex min-w-0 flex-col gap-3">
    <div className="flex flex-col gap-1"><h3 className="text-sm font-medium">Tus áreas</h3><p className="text-sm text-muted-foreground">Al tocar un área en tu sitio, se filtran sus vacantes. Arrastra con la manija o usa ⋯ para ordenarlas.</p></div>
    <ItemList items={items} min={0} max={AREA_ITEMS_MAX} onChange={onChange}
      countHint="Necesitas al menos una para publicar." countLabel={`${items.length} de ${AREA_ITEMS_MAX} áreas`} addLabel="Agregar área"
      limitHint="Ya agregaste todas las áreas del catálogo. Quita una para elegir otra."
      error={listError ? LIST_MESSAGES[listError.code] ?? fieldMessage(fieldErrors, block.id, "content.items") : undefined}
      empty={{ title: "Todavía no agregas áreas", description: "Agrega al menos una para publicar esta sección.", action: "Agregar área", icon: LayoutGrid }}
      create={() => addAreaItem(items)} reveal={reveal} onRemoved={removed}
      names={{ trigger: title => `Editar ${title}`, menu: title => `Más acciones de ${title}`, remove: "Quitar área" }}
      summary={item => areaLabel(item.key)} detail={item => item.description ?? "Sin descripción"}>
      {(item, index) => <>
        <AreaLookFields item={item} index={index} list={items} error={error} onChange={onChange} catalogIcons keyHelp="Las áreas que ya están en tu lista no aparecen para elegir." />
        <TextField label="Descripción" value={item.description} max={AREA_DESCRIPTION_MAX} multiline description="Opcional. Aparece debajo del nombre del área." error={error(`[${index}].description`)}
          onChange={description => onChange(items.map((entry, i) => i === index ? { ...entry, description } : entry))} />
      </>}
    </ItemList>
  </div>;
}
/** «Áreas de trabajo» areas (design/careers-areas-source/01): where they come from, then the
 * manual list or the optional per-area look. Going to manual loses nothing (overrides become
 * items); going back confirms first, because the backend refuses items in that mode. */
export function AreasSourceFields({ block, fieldErrors, reveal, onContent }: { block: Areas; fieldErrors: MappedFieldError[]; reveal?: { item: number; nonce: number } | null; onContent: (content: Content) => void }) {
  const { jobs } = useContext(AreaEditorContext);
  const [confirming, setConfirming] = useState(false);
  const [carried, setCarried] = useState<number | null>(null);
  const content = block.content;
  const source = areaSource(content);
  const latest = useRef(content); latest.current = content;
  // A «Deshacer» from the manual list belongs to that list: any source change (here or through the
  // editor's history) dismisses it.
  const shownSource = useRef(source);
  useEffect(() => {
    if (shownSource.current !== source) dismissActionResult(UNDO_TOAST);
    shownSource.current = source;
  }, [source]);
  const derived = deriveSiteAreas(jobs);
  const items = content.items ?? [];
  const sourceError = fieldMessage(fieldErrors, block.id, "content.source") ? "Elige de dónde salen las áreas." : undefined;
  // The other source's list, refused by the backend (each source saves only its own list).
  const mixedError = fieldErrors.some(error => error.blockId === block.id && error.field === "content.overrides" && error.code === "not_allowed") ? "Las personalizaciones de áreas no se guardan con áreas manuales."
    : source === "vacancies" && fieldErrors.some(error => error.blockId === block.id && error.field === "content.items") ? LIST_MESSAGES.not_allowed : undefined;
  function choose(next: AreaSource) {
    if (next === source) return;
    if (next === "manual") {
      const manual = toManualAreas(content, jobs);
      setCarried(manual.items?.length ?? 0);
      return onContent(manual);
    }
    setCarried(null);
    if (items.length > 0) return setConfirming(true);
    onContent(toVacancyAreas(content));
  }
  const described = items.filter(item => item.description).length;
  const today = derived.length === 0 ? "Hoy no tienes ninguna publicada con área." : `Hoy tus vacantes están en ${many(derived.length, "área", "áreas")}.`;
  return <div className="flex min-w-0 flex-col gap-5">
    <ChoiceList legend="¿De dónde salen las áreas?" value={source} onValueChange={value => choose(value as AreaSource)} error={sourceError} options={[
      { value: "vacancies", title: "Tomar de las vacantes publicadas", description: `Se arma sola con las áreas de tus vacantes. ${today}` },
      { value: "manual", title: "Ingresarlas manualmente", description: "Tú eliges las áreas, su ícono o foto y una descripción." },
    ]} />
    {mixedError && <FieldError>{mixedError}</FieldError>}
    {source === "manual" && carried !== null && carried > 0 && <p role="status" className="text-sm text-muted-foreground">{carried === 1 ? "Pasamos tu área personalizada a la lista. Agrégale una descripción si quieres." : `Pasamos tus ${carried} áreas personalizadas a la lista. Agrégales una descripción si quieres.`}</p>}
    {source === "manual"
      ? <ManualAreas block={block} fieldErrors={fieldErrors} reveal={reveal} onChange={next => onContent({ ...content, items: next })} onRestore={onContent} latest={() => latest.current} />
      : <>
        {derived.length === 0 && <div className="flex flex-col items-start gap-3 rounded-2xl bg-muted p-4">
          <FieldDescription>Hoy esta sección se ve vacía. No tienes vacantes publicadas con un área profesional. Las áreas aparecerán solas cuando publiques una.</FieldDescription>
          <Button type="button" variant="outline" className="min-h-10" onClick={() => choose("manual")}>Ingresar áreas manualmente</Button>
        </div>}
        <AreaOverrides block={block} fieldErrors={fieldErrors} counts={new Map(derived.map(area => [area.key, area.count]))} onChange={overrides => onContent({ ...content, overrides })} />
      </>}
    <ConfirmActionDialog open={confirming} onOpenChange={setConfirming} icon={ListRestart}
      title="¿Tomar las áreas de tus vacantes publicadas?"
      description={`Se quitarán ${items.length === 1 ? "tu área manual" : `tus ${items.length} áreas manuales`}${described === 0 ? "" : described === 1 ? " y su descripción" : ` y sus ${described} descripciones`}. El ícono o la foto de cada una se conserva para cuando esa área tenga vacantes.`}
      cancelLabel="Seguir con mis áreas" confirmLabel="Tomar de las vacantes"
      onConfirm={() => { setConfirming(false); onContent(toVacancyAreas(content)); }}>
      {derived.length === 0 && <p className="text-sm text-muted-foreground">Hoy no tienes vacantes publicadas con un área, así que la sección quedará vacía y no se mostrará en tu sitio.</p>}
    </ConfirmActionDialog>
  </div>;
}
