const MAX_RETURN_TO_LENGTH = 4096;
const INTERNAL_ORIGIN = "https://return-to.invalid";
/** Every candidate auth screen: returning to one of them is a loop. */
const CANDIDATE_AUTH_PAGE = /^\/candidato\/(?:login|ingresar|registro|verificar|recuperar)(?:\/|$)/i;
/** `/vacantes/<uuid>/postular`, optionally with the careers-site origin; nothing else. */
const APPLICATION_RETURN = /^\/vacantes\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/postular(?:\?origen=sitio)?$/i;

/** Decodes every `%XX` run and leaves a stray `%` as text. Throws when a run is
    not valid UTF-8, so an undecodable run can never shield the separators in it. */
function decodeEscapes(value: string): string {
  return value.replace(/(?:%[0-9A-Fa-f]{2})+/g, run => decodeURIComponent(run));
}

/** Untrusted `next` is a path, never a URL. Keep its original query encoding. */
export function safeReturnTo(value: string | null | undefined): string | null {
  if (!value || value.length > MAX_RETURN_TO_LENGTH) return null;
  // Whitespace is only refused in the raw value: a decoded `%20` in a search
  // query is legitimate, a literal space or tab is not.
  if (!value.startsWith("/") || /\s/u.test(value)) return null;
  let decoded = value;
  // Recheck nested escaping as well as URL dot-segment normalization. Bounded
  // decoding fails closed rather than permitting an encoded authority or loop.
  for (let depth = 0; depth < 8; depth++) {
    if (decoded.startsWith("//") || /[\\\p{Cc}\p{Cf}]/u.test(decoded)) return null;
    const url = new URL(decoded, INTERNAL_ORIGIN);
    // `/..//host` normalizes to an authority-like `//host` pathname.
    if (url.origin !== INTERNAL_ORIGIN || url.pathname.startsWith("//") || /^\/api(?:\/|$)/i.test(url.pathname)
      || CANDIDATE_AUTH_PAGE.test(url.pathname)) return null;
    let next: string;
    try {
      next = decodeURIComponent(decoded);
    } catch {
      // A malformed escape in the raw value is refused. Deeper, a stray `%` is a
      // decoded literal (`50%25` -> `50%`): keep decoding the valid escapes so
      // an encoded authority behind it is still exposed and checked.
      if (depth === 0) return null;
      try { next = decodeEscapes(decoded); } catch { return null; }
    }
    if (next === decoded) return value;
    decoded = next;
  }
  return null;
}

/** The vacancy a candidate `next` returns to when it is its application step (S5 apply gate), else `null`. */
export function applicationReturnJobId(next: string | null | undefined): string | null {
  const safe = safeReturnTo(next);
  return safe ? APPLICATION_RETURN.exec(safe)?.[1] ?? null : null;
}

/** Auth routes themselves are trusted constants; only `next` is untrusted. */
export function candidateAuthHref(route: "login" | "ingresar" | "registro" | "verificar" | "recuperar", next: string | null | undefined): string {
  const safe = safeReturnTo(next);
  return `/candidato/${route}${safe ? `?next=${encodeURIComponent(safe)}` : ""}`;
}
