import { DEFAULT_API_TIMEOUT_MS } from "../env/validate";
import { decodeAnswer, type Readable, type UnknownKeys } from "./unknown-keys";

export type RequestJsonError =
  | { kind: "timeout"; retryable: true }
  | { kind: "network"; retryable: true }
  | { kind: "status"; retryable: boolean; status: number }
  | { kind: "not_found"; retryable: false; status: number }
  | { kind: "invalid_response"; retryable: false };

/**
 * Transport outcome. `envelope` is the decoded non-2xx body and exists only for
 * callers that supply `errorDecoder`; every other caller keeps the exact
 * pre-envelope result shape (`E` defaults to `never`).
 */
type CapturedResponseHeaders = Partial<Record<"etag" | "idempotency-replayed", string>>;

export type RequestJsonResult<T, E = never> =
  | { ok: true; data: T; headers?: CapturedResponseHeaders }
  | { ok: false; error: RequestJsonError; envelope?: E };

export type RequestJsonOptions<T, E = never> = {
  /** Feature-owned decoder; the shared transport never imports feature schemas. */
  decoder: (value: unknown) => T;
  /**
   * What to do with a key of the answer that the decoder does not know. `ignore` shows everything else; `refuse` is for what is saved by
   * replacing what was read, where ignoring would erase it. Every caller says it: there is no default to forget.
   */
  unknownKeys: UnknownKeys;
  /** What may be missing from this answer without losing the rest; without it, a value that cannot be read refuses the whole answer. */
  readable?: Readable;
  timeoutMs?: number;
  /** Exact status that maps to a not-found result; every other status never does. */
  notFoundStatus?: number;
  /**
   * Exact success status. When supplied, only a response carrying this status is
   * a success: another success-class (`2xx`) response is an `invalid_response`,
   * because the endpoint contract was violated rather than a server error
   * reported, and its body is never decoded as an error envelope. Omitting the
   * option keeps the historical "any 2xx" rule every read caller relies on.
   * Non-2xx responses keep the existing status/not-found classification and
   * envelope decoding whatever the expected status is. A list accepts exactly
   * those statuses (for example `[200, 201]` for a create-or-return endpoint).
   */
  expectedStatus?: number | readonly number[];
  /** HTTP method. Omitting it keeps the GET-only default every read caller relies on. */
  method?: string;
  /**
   * JSON-serializable request body. When present the transport serializes it
   * with `JSON.stringify` and applies a `content-type: application/json` header
   * unless the caller supplied its own.
   */
  body?: unknown;
  /**
   * Extra request headers, merged over the transport defaults so a JSON caller
   * owns its content type and any tracing header. The transport never injects
   * `authorization`: authentication is the caller's explicit decision.
   */
  headers?: HeadersInit;
  /** Opt-in redirect rejection for credential-bearing calls; legacy defaults stay unchanged. */
  redirect?: "error";
  /**
   * Capture only requested, allowlisted headers from a successfully decoded
   * final fetch response (after any redirects). Values stay opaque strings.
   * Missing headers, an empty selection, and default callers add no result key.
   * Failures never carry captured headers; cookies/credentials are not exposed.
   */
  captureResponseHeaders?: readonly ("etag" | "idempotency-replayed")[];
  /**
   * Optional decoder for a non-2xx JSON body. When supplied, the decoded value
   * is attached to the failure result as `envelope`; an absent, unparsable, or
   * rejected body leaves it undefined without changing the classification.
   */
  errorDecoder?: (value: unknown) => E;
  /** Opt-in byte cap (1–65536) for streamed error JSON; legacy decoders are unchanged. */
  maxErrorBodyBytes?: number;
};

export async function requestJson<T, E = never>(
  url: string,
  options: RequestJsonOptions<T, E>,
): Promise<RequestJsonResult<T, E>> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, options.timeoutMs ?? DEFAULT_API_TIMEOUT_MS);

  try {
    const response = await fetch(url, buildRequestInit(options, controller.signal));

    const status = response.status;
    const succeeded =
      options.expectedStatus === undefined
        ? response.ok
        : typeof options.expectedStatus === "number"
          ? status === options.expectedStatus
          : options.expectedStatus.includes(status);

    if (!succeeded) {
      // A success-class body that misses the exact expected status is a success
      // payload, not an error envelope: it is classified without being read.
      if (response.ok) {
        return {
          ok: false,
          error: { kind: "invalid_response", retryable: false },
        };
      }
      const envelope = await decodeErrorEnvelope(response, options.errorDecoder, options.maxErrorBodyBytes, controller.signal);
      if (
        options.notFoundStatus !== undefined &&
        status === options.notFoundStatus
      ) {
        return failureResult(
          { kind: "not_found", retryable: false, status },
          envelope,
        );
      }
      return failureResult(
        {
          kind: "status",
          retryable: status === 429 || status >= 500,
          status,
        },
        envelope,
      );
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      // A transport-owned timeout that fires while the body is still being
      // consumed must stay classified as a retryable timeout, not a content defect.
      if (timedOut) {
        return { ok: false, error: { kind: "timeout", retryable: true } };
      }
      return {
        ok: false,
        error: { kind: "invalid_response", retryable: false },
      };
    }
    try {
      const data = decodeAnswer(options.decoder, payload, options.unknownKeys, url, options.readable);
      const headers = captureHeaders(response, options.captureResponseHeaders);
      return headers === undefined ? { ok: true, data } : { ok: true, data, headers };
    } catch {
      return {
        ok: false,
        error: { kind: "invalid_response", retryable: false },
      };
    }
  } catch {
    return {
      ok: false,
      error: timedOut
        ? { kind: "timeout", retryable: true }
        : { kind: "network", retryable: true },
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Allowlist at runtime too: never expose arbitrary response headers. */
function captureHeaders(
  response: Response,
  requested: RequestJsonOptions<unknown>["captureResponseHeaders"],
): CapturedResponseHeaders | undefined {
  if (requested === undefined) return undefined;
  const captured: CapturedResponseHeaders = {};
  for (const name of requested) {
    if (name !== "etag" && name !== "idempotency-replayed") continue;
    const value = response.headers.get(name);
    if (value !== null) captured[name] = value;
  }
  return Object.keys(captured).length === 0 ? undefined : captured;
}

/**
 * Builds a failure result. The `envelope` key is attached only when a decoder
 * actually produced a value, so a caller without `errorDecoder` (or whose body
 * could not be decoded) keeps the strict legacy runtime shape: no own
 * `envelope` property at all.
 */
function failureResult<T, E>(
  error: RequestJsonError,
  envelope: E | undefined,
): RequestJsonResult<T, E> {
  return envelope === undefined
    ? { ok: false, error }
    : { ok: false, error, envelope };
}

/**
 * Builds the fetch init from the transport defaults plus the caller's optional
 * method, JSON body, and header overrides. A read caller that passes none of
 * them keeps the previous request byte-for-byte: no `method`, no `body`, and
 * the single `accept` header.
 */
function buildRequestInit<T, E>(
  options: RequestJsonOptions<T, E>,
  signal: AbortSignal,
): RequestInit {
  const headers = new Headers({ accept: "application/json" });
  if (options.headers !== undefined) {
    new Headers(options.headers).forEach((value, name) => headers.set(name, value));
  }

  const init: RequestInit = { cache: "no-store", headers, signal };
  if (options.redirect !== undefined) init.redirect = options.redirect;
  if (options.method !== undefined) init.method = options.method;
  if (options.body !== undefined) {
    init.body = JSON.stringify(options.body);
    // A JSON caller may set its own content type; the default only fills the gap.
    if (!headers.has("content-type")) {
      headers.set("content-type", "application/json");
    }
  }
  return init;
}

/**
 * Decodes a non-2xx JSON body into the caller's envelope type. A missing
 * decoder, an unparsable body, or a rejecting decoder all collapse to
 * `undefined`: the failure classification never depends on the error body, and
 * no error-body detail can leak through the result.
 */
async function decodeErrorEnvelope<E>(
  response: Response,
  decoder?: (value: unknown) => E,
  maxBytes?: number,
  signal?: AbortSignal,
): Promise<E | undefined> {
  if (decoder === undefined) return undefined;
  try {
    const body = maxBytes === undefined
      ? await response.json()
      : await readBoundedErrorJson(response, maxBytes, signal);
    return decoder(body);
  } catch {
    return undefined;
  }
}

/** Limit actual bytes, not Content-Length, and stop stalled bodies at the deadline. */
async function readBoundedErrorJson(response: Response, maxBytes: number, signal?: AbortSignal): Promise<unknown> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 65536 || !response.body)
    throw new Error("Invalid error body budget");
  const reader = response.body.getReader();
  let onAbort: (() => void) | undefined;
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => reject(new Error("Error body deadline exceeded"));
    if (signal?.aborted) onAbort();
    else signal?.addEventListener("abort", onAbort, { once: true });
  });
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await Promise.race([reader.read(), aborted]);
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) throw new Error("Error body budget exceeded");
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch {
    // Do not await cancellation: an uncooperative stream must not hold the request open.
    void reader.cancel().catch(() => {});
    throw new Error("Unreadable error body");
  } finally {
    if (onAbort) signal?.removeEventListener("abort", onAbort);
    reader.releaseLock();
  }
}
