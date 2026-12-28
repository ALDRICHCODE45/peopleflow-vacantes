import type { DraftModel } from "../model";
import type { DraftFormState } from "../ui/draft-form-state";
import type { DraftSaveHandover } from "../ui/draft-save-state";
import type { DraftScreeningV2State } from "../ui/draft-screening-v2-state";

/**
 * After the first save the address is the one of the draft, and the router puts its page in the place of «nuevo» whenever
 * it answers. That page would start again from what was saved, without what somebody wrote meanwhile. So the editor that
 * leaves gives itself to the one that comes: what is written, where, and the save it goes on from.
 */
export type DraftHandover = {
  base: DraftModel; state: DraftFormState; questions: DraftScreeningV2State; step: number; save: DraftSaveHandover;
  /** The template it started with, and its questions as they entered. */
  starts: { id?: string; questions: DraftScreeningV2State };
  focus: { id: string; start: number | null; end: number | null } | null;
};

/** The change of page takes less than this; anybody who comes later opens the draft from the server. */
const MEANWHILE_MS = 5_000;
let given: { draftId: string; at: number; editor: DraftHandover } | null = null;

export const draftPath = (draftId: string) => `/empresa/vacantes/borradores/${draftId}`;

export function handOver(draftId: string, editor: DraftHandover) {
  // Leaving for another page is leaving: what was not saved was already asked about.
  given = window.location.pathname === draftPath(draftId) ? { draftId, at: Date.now(), editor } : null;
}

export function takeOver(draftId: string): DraftHandover | null {
  const editor = given?.draftId === draftId && Date.now() - given.at < MEANWHILE_MS ? given.editor : null;
  given = null;
  return editor;
}

/** Where the person was writing, before the page takes the field away. */
export function writingAt(): DraftHandover["focus"] {
  const field = document.activeElement;
  if (!field?.id) return null;
  const text = field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement ? field : null;
  return { id: field.id, start: text?.selectionStart ?? null, end: text?.selectionEnd ?? null };
}

export function writeAgain({ id, start, end }: NonNullable<DraftHandover["focus"]>) {
  const field = document.getElementById(id);
  field?.focus();
  if (start !== null && (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) field.setSelectionRange(start, end);
}
