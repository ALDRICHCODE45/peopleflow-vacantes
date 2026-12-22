"use client";

import { useId, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { DraftDescriptionEditor } from "@/features/jobs/drafts/ui/draft-description-editor";
import { deriveDraftDescriptionPlain } from "@/features/jobs/drafts/rich/plain";
import { cn } from "@/lib/utils";
import { parseVideoUrl, type SiteVideo } from "../../video";
import type { SiteBlockV2 } from "../../model";
import { SECTIONS_V2_ENABLED } from "../../sections-v2";
import { CollageField } from "./v2-fields";
import { AreasSourceFields } from "./areas-form";
import { mediaUrl } from "../../public/media";
import { ImageField } from "../media";
// Direct import: tests that stub `../media` (ImageField) keep the real video slot.
import { VideoField as BackgroundVideoField } from "../media/VideoField";
import { CompleteTarget, Counter, fieldMessage, TextField } from "./fields";
import type { FormProps } from "./section-form";

function VideoField({ value, onChange, error }: { value: SiteVideo | null; onChange: (value: SiteVideo | null) => void; error?: string }) {
  const id = useId();
  const canonical = (video: SiteVideo | null) => !video ? "" : video.provider === "youtube" ? `https://www.youtube.com/watch?v=${video.video_id}` : `https://vimeo.com/${video.video_id}`;
  const [url, setUrl] = useState(() => canonical(value));
  const [accepted, setAccepted] = useState(value);
  // Keep invalid/in-progress text local, but synchronize external draft loads.
  if (JSON.stringify(value) !== JSON.stringify(accepted)) { setAccepted(value); setUrl(canonical(value)); }
  const invalid = !!url.trim() && !parseVideoUrl(url);
  const message = invalid ? "Pega un enlace de YouTube o Vimeo." : error;
  return <Field data-invalid={!!message}><FieldLabel htmlFor={id}>Enlace del video</FieldLabel><Input id={id} className="min-h-10" inputMode="url" value={url} aria-invalid={!!message} aria-describedby={`${id}-help${message ? ` ${id}-error` : ""}`} onChange={event => {
    const next = event.target.value; setUrl(next);
    const parsed = parseVideoUrl(next);
    // Invalid text is never serialized as a video. Clear the old reference so
    // preview/publication cannot silently keep a different, stale video.
    setAccepted(parsed); onChange(parsed);
  }} /><FieldDescription id={`${id}-help`}>Usa un enlace de YouTube o Vimeo. Es necesario para publicar esta sección.</FieldDescription>
    {!invalid && value && <FieldDescription role="status">{value.provider === "youtube" ? "YouTube" : "Vimeo"} · {value.video_id}</FieldDescription>}
    {message && <FieldError id={`${id}-error`}>{message}</FieldError>}
  </Field>;
}
export function SimpleForm({ block, dispatch, fieldErrors, reveal }: FormProps) {
  const error = (path: string) => fieldMessage(fieldErrors, block.id, `content.${path}`);
  const change = (patch: Partial<typeof block.content>) => dispatch({ type: "content", id: block.id, content: { ...block.content, ...patch } as SiteBlockV2["content"] });
  const titleHelp = "Dale un título breve a esta sección. Es opcional.";
  switch (block.type) {
    case "hero": return <>
      <CompleteTarget name="title"><TextField label="Título principal" value={block.content.title} onChange={title => change({ title })} max={80} description="Presenta tu empresa. Es necesario para publicar." error={error("title")} multiline /></CompleteTarget>
      <TextField label="Subtítulo" value={block.content.subtitle} onChange={subtitle => change({ subtitle })} max={200} description="Invita a las personas a conocer tu equipo. Es opcional." error={error("subtitle")} multiline />
      {SECTIONS_V2_ENABLED && <TextField label="Frase de tu empresa" value={block.content.eyebrow} onChange={eyebrow => change({ eyebrow })} max={60} description="Aparece junto al nombre de la empresa, arriba del título. Es opcional." placeholder="Crece con nosotros" error={error("eyebrow")} />}
      {SECTIONS_V2_ENABLED && block.variant === "collage" ? <CollageField block={block} fieldErrors={fieldErrors} onChange={images => change({ images })} />
        : SECTIONS_V2_ENABLED && block.variant === "background_loop" ? <>
          <CompleteTarget name="background-video"><BackgroundVideoField label="Video de fondo" value={block.content.background_video} onChange={background_video => change({ background_video })} previewUrl={mediaUrl} error={error("background_video")} /></CompleteTarget>
          <CompleteTarget name="cover"><ImageField kind="cover" label="Imagen de portada" description="Es el póster del video: se ve mientras carga y cuando la persona prefiere menos movimiento. Es necesaria para publicar." value={block.content.cover} onChange={cover => change({ cover })} previewUrl={mediaUrl} error={error("cover")} /></CompleteTarget>
        </>
        : <ImageField kind="cover" label="Imagen de portada" description="Una imagen que represente a tu empresa. Es opcional." value={block.content.cover} onChange={cover => change({ cover })} previewUrl={mediaUrl} error={error("cover")} />}
      {/* With sections v2 the buttons have their own «Botones» group. */}
      <FieldDescription>{SECTIONS_V2_ENABLED ? "La identidad de tu empresa se toma de tu perfil." : "El botón «Ver vacantes» lleva a las vacantes de este sitio. «Conoce la empresa» aparece si hay una Historia visible. La identidad de tu empresa se toma de tu perfil."}</FieldDescription>
    </>;
    case "story": {
      const count = [...(deriveDraftDescriptionPlain(block.content.body) ?? "")].length;
      return <>
        <TextField label="Título" value={block.content.title} onChange={title => change({ title })} max={80} description={titleHelp} error={error("title")} />
        <CompleteTarget name="story-body"><DraftDescriptionEditor value={block.content.body} onChange={body => change({ body })} ariaLabel="Historia de la empresa" label="Historia de la empresa" toolbarLabel="Formato de la historia" compactToolbar error={error("body") ?? (count > 5000 ? "Usa hasta 5000 caracteres." : undefined)} publicationRequired /></CompleteTarget>
        <div className="flex flex-wrap items-start justify-between gap-2"><FieldDescription className="min-w-0 flex-1">Cuenta tu historia con texto, listas y enlaces. Agrega contenido para publicar.</FieldDescription><Counter count={count} max={5000} /></div>
        <ImageField kind="story" label="Imagen de la historia" description="Acompaña tu historia con una imagen. Es opcional." value={block.content.image} onChange={image => change({ image })} previewUrl={mediaUrl} error={error("image")} />
      </>;
    }
    case "video": return <>
      <TextField label="Título" value={block.content.title} onChange={title => change({ title })} max={80} description={titleHelp} error={error("title")} />
      <TextField label="Descripción" value={block.content.description} onChange={description => change({ description })} max={200} description="Explica qué van a conocer en el video. Es opcional." error={error("description")} multiline />
      <CompleteTarget name="video"><VideoField value={block.content.video} onChange={video => change({ video })} error={error("video")} /></CompleteTarget>
    </>;
    case "jobs": return <>
      <TextField label="Título" value={block.content.title} onChange={title => change({ title })} max={80} description="Si lo dejas vacío, mostramos «Vacantes abiertas»." error={error("title")} />
      <TextField label="Subtítulo" value={block.content.intro} onChange={intro => change({ intro })} max={200} description="Agrega una invitación a postularse. Es opcional." error={error("intro")} multiline />
      <FieldDescription>Se muestran automáticamente las vacantes publicadas de tu empresa.</FieldDescription>
      <a className={cn(buttonVariants({ variant: "outline" }), "min-h-10 self-start")} href="/empresa/vacantes">Administrar vacantes</a>
    </>;
    case "closing": return <>
      <CompleteTarget name="title"><TextField label="Título" value={block.content.title} onChange={title => change({ title })} max={80} description="Cierra con una invitación. Es necesario para publicar." error={error("title")} /></CompleteTarget>
      <TextField label="Texto" value={block.content.text} onChange={text => change({ text })} max={240} description="Anima a las personas a sumarse a tu equipo. Es opcional." error={error("text")} multiline />
      <FieldDescription>El botón «Ver vacantes» lleva a las vacantes de este sitio. Los enlaces sociales se toman del perfil de tu empresa.</FieldDescription>
    </>;
    case "areas": return <>
      <CompleteTarget name="title"><TextField label="Título" value={block.content.title} onChange={title => change({ title })} max={80} description="Por ejemplo, «Encuentra tu lugar». Es necesario para publicar." error={error("title")} /></CompleteTarget>
      <TextField label="Introducción" value={block.content.intro} onChange={intro => change({ intro })} max={200} description="Invita a explorar las vacantes por área. Es opcional." error={error("intro")} multiline />
      <AreasSourceFields block={block} fieldErrors={fieldErrors} reveal={reveal} onContent={content => dispatch({ type: "content", id: block.id, content })} />
    </>;
    case "talent_cta": return <>
      <CompleteTarget name="title"><TextField label="Título" value={block.content.title} onChange={title => change({ title })} max={80} description="Invita a dejar su CV aunque no haya una vacante para su perfil. Es necesario para publicar." error={error("title")} /></CompleteTarget>
      <TextField label="Texto" value={block.content.text} onChange={text => change({ text })} max={240} description="Cuenta qué pasa con su CV. Es opcional." error={error("text")} multiline />
      <TextField label="Texto del botón" value={block.content.button_label} onChange={button_label => change({ button_label })} max={24} description="Por ejemplo, «Dejar mi CV»." error={error("button_label")} />
      <FieldDescription>El formulario para dejar el CV llega en una próxima entrega.</FieldDescription>
    </>;
    default: return null;
  }
}
