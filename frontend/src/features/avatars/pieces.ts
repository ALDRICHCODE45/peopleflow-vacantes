import type { Avatars, Selection } from "pixitoons";
import type { Recipe } from "./model";

/** What can be changed of a made one, in the words of the window, and what each value looks like. */
export type Piece = "hair" | "hair_color" | "tone" | "t" | "face" | "eye" | "expr" | "beard" | "glasses" | "hat" | "cloth" | "cloth_color";
export const PARTS: readonly { name: string; pieces: readonly { id: Piece; name: string }[] }[] = [
  { name: "Cabello", pieces: [{ id: "hair", name: "Peinado" }, { id: "hair_color", name: "Color" }] },
  { name: "Piel", pieces: [{ id: "tone", name: "Tono de piel" }] },
  { name: "Cara", pieces: [{ id: "t", name: "Rasgos" }, { id: "face", name: "Forma" }, { id: "eye", name: "Color de ojos" }] },
  { name: "Gesto", pieces: [{ id: "expr", name: "Gesto" }] },
  { name: "Barba", pieces: [{ id: "beard", name: "Barba" }] },
  { name: "Lentes", pieces: [{ id: "glasses", name: "Lentes" }] },
  { name: "Cabeza", pieces: [{ id: "hat", name: "En la cabeza" }] },
  { name: "Ropa", pieces: [{ id: "cloth", name: "Prenda" }, { id: "cloth_color", name: "Color" }] },
];
const WORDS: Partial<Record<Piece, Readonly<Record<string, string>>>> = {
  hair: { bald: "Sin cabello", long_straight: "Largo lacio", long_curly: "Largo rizado", bob_bangs: "Corto con flequillo", bun_top: "Chongo", box_braids: "Trenzas finas", afro_medium: "Afro", pixie: "Pixie", lob: "A los hombros", long_wavy: "Largo ondulado", curls_shoulder: "Rizos", pony_high: "Coleta", braids_two: "Dos trenzas", space_buns: "Dos chongos", half_up: "Medio recogido", locs_long: "Rastas largas", afro_puffs: "Dos pompones", crew: "Corto", pompadour: "Copete", curls_short: "Rizos cortos", locs_short: "Rastas", manbun: "Chongo", afro_short: "Afro corto", buzz: "Al ras", side_part: "De lado", slick_back: "Hacia atrás", quiff: "Peinado arriba", fauxhawk: "Cresta corta", twists_short: "Trencitas", receding: "Con entradas", fade_top: "Degradado" },
  beard: { none: "Sin barba", stubble_light: "De un día", stubble_heavy: "De tres días", short_boxed: "Corta", full: "Completa", full_long: "Larga", goatee: "Candado", goatee_narrow: "Candado fino", goatee_mustache: "Candado y bigote", goatee_mustache_strap: "Contorno", circle: "Redonda", van_dyke: "Perilla", van_dyke_full: "Perilla llena", handlebar: "Bigote curvo", chevron: "Bigote" },
  glasses: { none: "Sin lentes", round: "Redondos", rect: "Cuadrados", sun_aviator: "De sol" },
  hat: { none: "Nada", beanie: "Gorro", cap: "Gorra", hijab: "Hiyab", kippah_knit: "Kipá" },
  expr: { smile: "Sonrisa", neutral: "Tranquila", laugh: "Risa", wink: "Guiño", smirk: "Media sonrisa", wide: "Sorpresa", oh: "¡Oh!", skeptical: "Con duda", tongue: "Lengua fuera", sleepy: "Con sueño", kiss: "Beso" },
  cloth: { tee: "Playera", hoodie: "Sudadera", button_shirt: "Camisa" },
  t: { tF: "Femeninos", tM: "Masculinos" },
};
export type Swatch = { value: string; color: string; name: string; dark?: boolean };
export const SWATCHES: Partial<Record<Piece, readonly Swatch[]>> = {
  hair_color: [{ value: "black", color: "#1d1a1c", name: "Negro" }, { value: "darkbrown", color: "#4a2f22", name: "Castaño oscuro" }, { value: "lightbrown", color: "#9a6b42", name: "Castaño claro" }, { value: "golden", color: "#d9ac52", name: "Rubio", dark: true }, { value: "ginger", color: "#b9562a", name: "Pelirrojo" }],
  eye: [{ value: "darkbrown", color: "#4a2f22", name: "Café" }, { value: "green", color: "#5f8a55", name: "Verde" }, { value: "blue", color: "#4f86bd", name: "Azul" }],
  cloth_color: [{ value: "white", color: "#f2f2f2", name: "Blanco", dark: true }, { value: "gray", color: "#8f949c", name: "Gris" }, { value: "black", color: "#222126", name: "Negro" }, { value: "navy", color: "#25345c", name: "Azul marino" }, { value: "red", color: "#c5262d", name: "Rojo" }],
};
export const wordOf = (piece: Piece, value: string | number) => WORDS[piece]?.[value] ?? (piece === "tone" ? `Tono ${value}` : piece === "face" ? `Forma ${String(value).replace(/\D/g, "")}` : String(value));

/** The values to choose from, for this kind of face. */
export function valuesOf(avatars: Avatars, recipe: Recipe, piece: Piece): (string | number)[] {
  const values = avatars.options(String(recipe.t), String(recipe.face))[piece], words = WORDS[piece];
  // The library also has mouths to talk; the window offers only the gestures it can name.
  return piece === "expr" && words ? Object.keys(words).filter(value => values.includes(value)) : values;
}

const FIRST: Readonly<Record<string, string>> = { expr: "smile", beard: "none", glasses: "none", hat: "none" };
const FIELDS = ["expr", "tone", "eye", "hair", "hair_color", "beard", "glasses", "hat", "cloth", "cloth_color"] as const;
/** The recipe with only what exists: a hairstyle of the other kind of face, or a piece of another version, becomes one that does. */
export function fit(avatars: Avatars, recipe: Recipe): Recipe {
  const t = recipe.t === "tF" ? "tF" : "tM", faces = avatars.options(t).face, face = faces.includes(recipe.face) ? recipe.face : faces[0], options = avatars.options(t, String(face));
  const out: Recipe = { t, face };
  for (const field of FIELDS) {
    const values = options[field], wish = field === "hair" ? t === "tF" ? "long_wavy" : "side_part" : FIRST[field];
    out[field] = values.includes(recipe[field]) ? recipe[field] : values.includes(wish) ? wish : values[0];
  }
  return out;
}
export const selectionOf = (avatars: Avatars, recipe: Recipe): Selection => avatars.select("peopleflow", recipe);
