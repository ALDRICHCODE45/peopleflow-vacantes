import { z } from "zod";

/** The faces of the members (docs/contracts/avatars-v1.md). Candidates never have one. */
export const BACKGROUNDS = [
  { id: "lilac", color: "#C9BCE8", name: "Lila" }, { id: "blue", color: "#A9C4E8", name: "Azul" }, { id: "mint", color: "#9FD8C6", name: "Menta" }, { id: "lime", color: "#CFDB9F", name: "Lima" },
  { id: "yellow", color: "#EFD08E", name: "Amarillo" }, { id: "peach", color: "#F2B08F", name: "Durazno" }, { id: "pink", color: "#EBA9B4", name: "Rosa" }, { id: "sand", color: "#D3C6B4", name: "Arena" },
] as const;
export type Background = (typeof BACKGROUNDS)[number]["id"];
export const isBackground = (value: string): value is Background => BACKGROUNDS.some(({ id }) => id === value);
/** A colour of a later version is shown as the first one. */
export const colorOf = (value: string) => (BACKGROUNDS.find(({ id }) => id === value) ?? BACKGROUNDS[0]).color;

const look = z.object({ background: z.string(), face: z.string().nullable(), version: z.string().nullable() });
export const recipeSchema = z.record(z.union([z.string(), z.number()]));
export const mineSchema = look.extend({ recipe: recipeSchema.nullable() });
export const facesSchema = z.object({ mine: mineSchema.nullable(), people: z.array(look.extend({ user_id: z.string(), name: z.string().nullable() })) });
export type Look = z.infer<typeof look>;
/** The pieces of a made one: which hair, which glasses… */
export type Recipe = z.infer<typeof recipeSchema>;
export type Mine = z.infer<typeof mineSchema>;
export type Faces = z.infer<typeof facesSchema>;
export type Choice = { background: Background; face: string } | { background: Background; recipe: Recipe; picture: string };

/** Where the picture of somebody is; null when there is nothing to show but their initials. */
export function pictureOf(look: Look, userId: string): string | null {
  if (look.face) return /^[a-z0-9-]{1,40}$/.test(look.face) ? `/avatares/caras/${look.face}.webp` : null;
  return look.version ? `/api/company/avatars/${encodeURIComponent(userId)}?v=${encodeURIComponent(look.version)}` : null;
}
