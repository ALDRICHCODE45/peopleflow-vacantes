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

const told = new Set<string>();
const TOLD_AT_MOST = 200;
const OPAQUE = /^(?:[0-9a-f]{8}-[0-9a-f-]{27}|[\w-]{24,})$/i;
/** Names only, never a value; the route without ids, and each thing once: it is for us to look at the contract, not a log of requests. */
function report(url: string, extras: readonly Extra[]): void {
  const route = new URL(url, "http://api").pathname.split("/").map(part => OPAQUE.test(part) ? ":id" : part).join("/");
  for (const { name } of extras) {
    if (told.has(`${route} ${name}`) || told.size >= TOLD_AT_MOST) continue;
    told.add(`${route} ${name}`);
    console.warn("api_unknown_key", route, name);
  }
}

/**
 * Decodes an answer; with `ignore`, a key that the schema does not know is taken out and reported instead of losing the whole answer. The schemas stay
 * exact: they also check what is written. Anything else that is wrong is refused as always.
 */
export function decodeAnswer<T>(decoder: (value: unknown) => T, value: unknown, unknownKeys: UnknownKeys, url: string): T {
  try {
    return decoder(value);
  } catch (error) {
    const extras = unknownKeys === "ignore" && error instanceof ZodError ? extrasOf(error.issues) : null;
    // The fewest that make it readable: of two variants alike, the first one blames also the keys that only the second one knows.
    for (const some of fewestFirst(extras ?? [])) {
      let data: T;
      try { data = decoder(without(value, some)); } catch { continue; }
      report(url, some);
      return data;
    }
    throw error;
  }
}

/** The same for the few reads that do not go through `requestJson`: files and forms. */
export function readAnswer<T>(schema: ZodType<T, ZodTypeDef, unknown>, value: unknown, unknownKeys: UnknownKeys, url: string): { success: true; data: T } | { success: false } {
  try {
    return { success: true, data: decodeAnswer(answer => schema.parse(answer), value, unknownKeys, url) };
  } catch {
    return { success: false };
  }
}
