import { ZodError, type ZodIssue, type ZodType, type ZodTypeDef } from "zod";

/** What a read does with a key its page does not know (odd/tasks/tolerant-reads.md). `refuse` where the page saves by replacing what it read. */
export type UnknownKeys = "ignore" | "refuse";

/** One unknown key of one kind of place: `participations.*.new_key`, and everywhere it is. */
type Extra = { name: string; at: { path: (string | number)[]; key: string }[] };

/** The keys to blame, when they are the only thing wrong; null when anything else is. */
function extrasOf(issues: readonly ZodIssue[]): Extra[] | null {
  const extras = new Map<string, Extra>();
  const blame = (issue: ZodIssue): boolean => {
    // Every variant of a union that only has keys to blame says which: the fewest that work are chosen later.
    if (issue.code === "invalid_union") return issue.unionErrors.filter(error => error.issues.every(blame)).length > 0;
    if (issue.code !== "unrecognized_keys") return false;
    for (const key of issue.keys) {
      const name = [...issue.path.map(step => typeof step === "number" ? "*" : step), /^\w{1,60}$/.test(key) ? key : "?"].join(".");
      const extra = extras.get(name) ?? { name, at: [] };
      extra.at.push({ path: issue.path, key });
      extras.set(name, extra);
    }
    return true;
  };
  return issues.every(blame) ? [...extras.values()] : null;
}

function without(value: unknown, extras: readonly Extra[]): unknown {
  const copy = structuredClone(value);
  for (const { at } of extras) for (const { path, key } of at) {
    let place = copy as Record<string | number, unknown> | undefined;
    for (const step of path) place = place?.[step] as typeof place;
    if (place) delete place[key];
  }
  return copy;
}

/** From one alone to all together. With many, all at once: nobody tries a thousand combinations while a page waits. */
function* fewestFirst(extras: readonly Extra[]): Generator<Extra[]> {
  if (extras.length <= 4) {
    const all = Array.from({ length: 2 ** extras.length - 1 }, (_, mask) => extras.filter((__, bit) => (mask + 1) & (1 << bit)));
    yield* all.sort((a, b) => a.length - b.length);
  } else yield [...extras];
}

type Shown = Readonly<Record<string, null | readonly []>>;

/**
 * What may be missing from an answer without losing the rest. Only what is shown and changes nothing: never a state, a discard, a permission,
 * a contact or an id. The schema that owns the fields has an optional `unreadable`, and the one that owns the list an optional
 * `unreadable_items`; the API never sends them: the page says with them that something is not there.
 */
export type Readable = {
  /** Fields of the answer that are only shown, and what takes their place. */
  shown?: Shown;
  /** The list whose items are read one by one: an item that cannot be read is counted, unless only one of its `item` fields is wrong. */
  list?: string;
  item?: Shown;
};

type Place = Record<string | number, unknown>;

/** Empties the field that `path` points at, when it is only shown, and says its name. */
function emptied(owner: unknown, path: readonly (string | number)[], shown: Shown = {}): string | null {
  const field = Object.keys(shown).find(name => name.split(".").every((part, depth) => path[depth] === part));
  const steps = field?.split(".") ?? [], last = steps.pop();
  const parent = steps.reduce<unknown>((place, step) => (place as Place | null | undefined)?.[step], owner);
  if (!field || !last || typeof parent !== "object" || parent === null) return null;
  (parent as Place)[last] = shown[field] === null ? null : [];
  const item = owner as Place;
  item.unreadable = [...new Set([...(item.unreadable as string[] | undefined ?? []), field])];
  return field;
}

/** The same answer without what cannot be read, and its names; null when something that matters is wrong. */
function withoutUnreadable(value: unknown, issues: readonly ZodIssue[], { shown, list, item }: Readable): { value: unknown; names: string[] } | null {
  const copy = structuredClone(value) as Place, names = new Set<string>(), gone = new Set<number>();
  for (const { path } of issues) {
    const field = emptied(copy, path, shown);
    if (field) { names.add(field); continue; }
    const [first, index] = path, items = list && first === list ? copy[list] : null;
    if (!Array.isArray(items) || typeof index !== "number") return null;
    const inside = path.slice(2), part = emptied(items[index], inside, item);
    if (!part) gone.add(index);
    names.add([list, "*", ...(part ? [part] : inside.map(step => typeof step === "number" ? "*" : step))].join("."));
  }
  if (list && gone.size) {
    copy[list] = (copy[list] as unknown[]).filter((_, at) => !gone.has(at));
    copy.unreadable_items = (copy.unreadable_items as number | undefined ?? 0) + gone.size;
  }
  return { value: copy, names: [...names] };
}

const told = new Set<string>();
const TOLD_AT_MOST = 200;
const OPAQUE = /^(?:[0-9a-f]{8}-[0-9a-f-]{27}|[\w-]{24,})$/i;
/** Names only, never a value; the route without ids, and each thing once: it is for us to look at the contract, not a log of requests. */
function report(what: "api_unknown_key" | "api_unreadable_value", url: string, names: readonly string[]): void {
  const route = new URL(url, "http://api").pathname.split("/").map(part => OPAQUE.test(part) ? ":id" : part).join("/");
  for (const name of names) {
    if (told.has(`${route} ${name}`) || told.size >= TOLD_AT_MOST) continue;
    told.add(`${route} ${name}`);
    console.warn(what, route, name);
  }
}

/**
 * Decodes an answer; with `ignore`, a key that the schema does not know is taken out and reported instead of losing the whole answer, and with
 * `readable` so is a value that is only shown. The schemas stay exact: they also check what is written. Anything else that is wrong is refused as always.
 */
export function decodeAnswer<T>(decoder: (value: unknown) => T, value: unknown, unknownKeys: UnknownKeys, url: string, readable?: Readable): T {
  let failure: unknown;
  try {
    return decoder(value);
  } catch (error) {
    failure = error;
  }
  if (readable) {
    // Taking something out may show that something else was wrong behind it: a few rounds, never without end.
    for (let round = 0; round < 3 && failure instanceof ZodError; round++) {
      const wrong = failure.issues.filter(issue => extrasOf([issue]) === null);
      const rest = wrong.length ? withoutUnreadable(value, wrong, readable) : null;
      if (!rest) break;
      value = rest.value;
      report("api_unreadable_value", url, rest.names);
      try { return decoder(value); } catch (error) { failure = error; }
    }
  }
  const extras = unknownKeys === "ignore" && failure instanceof ZodError ? extrasOf(failure.issues) : null;
  // The fewest that make it readable: of two variants alike, the first one blames also the keys that only the second one knows.
  for (const some of fewestFirst(extras ?? [])) {
    let data: T;
    try { data = decoder(without(value, some)); } catch { continue; }
    report("api_unknown_key", url, some.map(extra => extra.name));
    return data;
  }
  throw failure;
}

/** The same for the few reads that do not go through `requestJson`: files and forms. */
export function readAnswer<T>(schema: ZodType<T, ZodTypeDef, unknown>, value: unknown, unknownKeys: UnknownKeys, url: string, readable?: Readable): { success: true; data: T } | { success: false } {
  try {
    return { success: true, data: decodeAnswer(answer => schema.parse(answer), value, unknownKeys, url, readable) };
  } catch {
    return { success: false };
  }
}
