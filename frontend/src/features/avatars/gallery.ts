import people from "./people.json";
import type { Recipe } from "./model";

/** The pieces of each of the people, so that any of them can be changed. */
const RECIPES: Readonly<Record<string, Recipe>> = people;
export const recipeOf = (face: string | null | undefined): Recipe | null => face && Object.hasOwn(RECIPES, face) ? RECIPES[face] : null;

const PEOPLE = Object.keys(people);
const TOONS = ["theo", "noa", "ines", "kai", "marlo", "mira", "aster", "eden", "juno", "omar", "lumi", "rowan", "zuri", "mio", "pax", "roux", "ren", "sota", "aoi", "sora"].map(name => `s-${name}`);
const ANIMALS: Readonly<Record<string, string>> = {
  "s-ember-fox": "Zorro", "s-moss-capybara": "Capibara", "s-honey-bear": "Oso", "s-moon-cat": "Gato", "s-comet-shiba": "Shiba", "s-puddle-penguin": "Pingüino", "s-rain-frog": "Rana",
  "s-cloud-bunny": "Conejo", "s-cocoa-raccoon": "Mapache", "s-sprout-hedgehog": "Erizo", "s-star-duck": "Pato", "s-bloom-deer": "Venado", "s-shell-otter": "Nutria", "s-dream-alpaca": "Alpaca",
  "s-pebble-seal": "Foca", "s-acorn-squirrel": "Ardilla", "s-peach-hamster": "Hámster", "s-snow-ferret": "Hurón", "s-dusk-bat": "Murciélago", "s-lantern-moth": "Polilla",
};
const PETS = Object.keys(ANIMALS);

/** Three people, one of the others: whoever opens the list sees at once that there is of everything. */
function mixed(): string[] {
  const others = TOONS.flatMap((toon, index) => [toon, PETS[index]]), all: string[] = [];
  PEOPLE.forEach((face, index) => { all.push(face); if (index % 3 === 2 && others.length) all.push(others.shift()!); });
  return [...all, ...others];
}
export const GROUPS = [
  { id: "all", name: "Todos", faces: mixed() }, { id: "people", name: "Personas", faces: PEOPLE }, { id: "toons", name: "Dibujitos", faces: TOONS }, { id: "pets", name: "Animalitos", faces: PETS },
] as const;
export type Group = (typeof GROUPS)[number]["id"];
export const EVERYBODY: readonly string[] = PEOPLE;

/** How a face is called for whoever cannot see it. */
export function faceName(face: string): string {
  if (ANIMALS[face]) return ANIMALS[face];
  const toon = TOONS.indexOf(face);
  return toon >= 0 ? `Dibujito ${toon + 1}` : `Persona ${PEOPLE.indexOf(face) + 1}`;
}
