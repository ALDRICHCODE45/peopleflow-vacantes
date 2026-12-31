import type { Avatars } from "pixitoons";
import type { Recipe } from "./model";
import { selectionOf } from "./pieces";

/**
 * Where an avatar is put together, in the browser. The library and its pieces come from our own site (never from its CDN)
 * and only when somebody opens «Armar el mío».
 */
let ready: Promise<Avatars> | null = null;
export function workshop(): Promise<Avatars> {
  return ready ??= import("pixitoons").then(({ createAvatars, VERSION }) => createAvatars({ base: `/avatares/piezas/${VERSION}/`, imageBytes: 96e6, colorBytes: 64e6 }))
    .catch(error => { ready = null; throw error; });
}

const pictures = new Map<string, Promise<string>>();
/** The address of a picture of these pieces, drawn once for each size. */
export function drawn(avatars: Avatars, recipe: Recipe, size: number): Promise<string> {
  const which = `${size}:${JSON.stringify(recipe)}`, known = pictures.get(which);
  if (known) return known;
  const url = avatars.toURL(selectionOf(avatars, recipe), { size, background: "transparent" });
  pictures.set(which, url);
  url.catch(() => pictures.delete(which));
  return url;
}

/** The picture that is kept: 256 px, in base64. */
export async function toKeep(avatars: Avatars, recipe: Recipe): Promise<string> {
  const blob = await avatars.toBlob(selectionOf(avatars, recipe), { size: 256, background: "transparent", type: "image/png" });
  return new Promise((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** When the window closes nothing of this is needed: its memory goes back. */
export function closeWorkshop() {
  for (const url of pictures.values()) void url.then(URL.revokeObjectURL, () => {});
  pictures.clear();
  ready = null;
}
