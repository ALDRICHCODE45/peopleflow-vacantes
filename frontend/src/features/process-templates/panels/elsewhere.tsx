import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Selection } from "../selection";
import { Note } from "./parts";

/** What the map of a vacancy shows and another place of the vacancy changes: one thing is never changed in two. */
const PLACES: Partial<Record<Selection["piece"], { where: string; text: string; href: (vacancy: string) => string }>> = {
  questions: { where: "la vacante", text: "Las preguntas son parte de lo que publicas.", href: vacancy => `/empresa/vacantes/borradores/${vacancy}` },
  checklist: { where: "Evaluación", text: "Es la misma en todas las columnas que la revisan.", href: vacancy => `/empresa/vacantes/${vacancy}/configuracion/evaluacion` },
  delivered: { where: "Entrega y plazas", text: "Cuántos y para cuándo se dicen allá.", href: vacancy => `/empresa/vacantes/${vacancy}/configuracion/entrega` },
  portal: { where: "Personas", text: "Ahí eliges también quién la ve.", href: vacancy => `/empresa/vacantes/${vacancy}/configuracion/personas#cliente` },
};
export const isElsewhere = (piece: Selection["piece"]) => PLACES[piece] !== undefined;

export function Elsewhere({ piece, vacancy }: { piece: Selection["piece"]; vacancy: string }) {
  const place = PLACES[piece];
  if (!place) return null;
  return <div className="flex flex-col items-start gap-3 px-4.5 pb-6"><Note>{place.text}</Note>
    <Button variant="outline" nativeButton={false} render={<Link href={place.href(vacancy)} />} className="h-10 rounded-xl px-3.5 pointer-coarse:h-11">Cambiar en {place.where}<ArrowUpRight aria-hidden="true" data-icon="inline-end" /></Button></div>;
}
