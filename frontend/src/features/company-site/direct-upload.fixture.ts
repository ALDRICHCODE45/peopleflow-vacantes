import { vi } from "vitest";

/** Test-only XMLHttpRequest: records the request; `FakeXhr.respond` decides how storage / the route answers. */
type Listener = (event: { loaded: number; total: number; lengthComputable: boolean }) => void;
export class FakeXhr {
  static all: FakeXhr[] = [];
  static get last() { return FakeXhr.all[FakeXhr.all.length - 1]; }
  /** Default: storage accepts the PUT with an empty 200. */
  static respond: (xhr: FakeXhr) => void = xhr => xhr.finish(200, undefined);
  method = ""; url = ""; headers: Record<string, string> = {}; body: unknown = null; status = 0; responseText = ""; timeout = 0;
  withCredentials = false; onload: (() => void) | null = null; onerror: (() => void) | null = null; ontimeout: (() => void) | null = null; onabort: (() => void) | null = null;
  upload = { onprogress: null as Listener | null };
  abort = vi.fn(() => this.onabort?.());
  constructor() { FakeXhr.all.push(this); }
  open(method: string, url: string) { this.method = method; this.url = url; }
  setRequestHeader(name: string, value: string) { this.headers[name] = value; }
  send(body: unknown) { this.body = body; queueMicrotask(() => FakeXhr.respond(this)); }
  finish(status: number, value: unknown) { this.status = status; this.responseText = value === undefined ? "" : JSON.stringify(value); this.onload?.(); }
}

export type FetchAnswer = Response | Error | ((init?: RequestInit) => Promise<Response>);
/**
 * Stubs XMLHttpRequest and a fetch that answers by path: each path has a queue whose last answer
 * repeats. Returns `answer(path, ...values)` to replace a queue and `calls()` with the fetched paths.
 */
export function stubDirectUpload(initial: Record<string, FetchAnswer[]>) {
  let answers: Record<string, FetchAnswer[]> = { ...initial };
  FakeXhr.all = [];
  FakeXhr.respond = xhr => xhr.finish(200, undefined);
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const queue = answers[String(input)] ?? [];
    const next = queue.length > 1 ? queue.shift()! : queue[0];
    if (!next) throw new Error(`unexpected fetch ${String(input)}`);
    if (next instanceof Error) throw next;
    return typeof next === "function" ? next(init) : next.clone();
  }));
  return {
    answer: (path: string, ...values: FetchAnswer[]) => { answers[path] = values; },
    reset: (next: Record<string, FetchAnswer[]>) => { answers = { ...next }; },
    calls: () => vi.mocked(fetch).mock.calls.map(([input]) => String(input)),
  };
}
