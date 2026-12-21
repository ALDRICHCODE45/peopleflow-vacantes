/**
 * «Vacantes abiertas» (T6d; L2, L5, L16): build-time read of the public `GET /v2/jobs?limit=10`.
 *
 * The API has no CORS (L2), so the list is fetched when Astro renders the pages and baked into the HTML; a scheduled
 * rebuild keeps it fresh (README «Vacantes abiertas»). This module never throws: any failure (network, timeout, HTTP
 * status, bad JSON, wrong shape) yields `[]` plus one build-log warning, and the section is then not rendered.
 *
 * Wire shape: `publicJobsListSchema` / `publicJobItemSchema` in the vacantes frontend
 * (frontend/src/features/jobs/schemas.ts, origin/main fa55189e) — `{ items, next_cursor, total? }`, items discriminated
 * by `source: "vacancy" | "legacy"`. Hand-validated (no zod dependency here): strict on the fields a card shows,
 * tolerant of extra fields; a malformed item is dropped, never repaired.
 */

/** Cards shown at most (the request asks for exactly this many). */
export const JOBS_LIMIT = 10;
/** Build-time fetch timeout. */
export const JOBS_TIMEOUT_MS = 8000;

const WORK_MODES = ['onsite', 'remote', 'hybrid'] as const;
const CURRENCIES = ['MXN', 'USD'] as const;
const PAY_PERIODS = ['hourly', 'weekly', 'semimonthly', 'monthly', 'yearly'] as const;
const BASES = ['gross', 'net'] as const;

export type WorkMode = (typeof WORK_MODES)[number];
export type Currency = (typeof CURRENCIES)[number];
export type PayPeriod = (typeof PAY_PERIODS)[number];

/** `COMPENSATION_MONEY_PATTERN` of the vacantes frontend: 0..999999999999 with at most two decimals, no sign/commas. */
const MONEY = /^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** ISO 8601 date-time with a mandatory offset (`Z` or ±hh:mm), like zod's `datetime({ offset: true })`. */
const OFFSET_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

export type PublicSalary =
  | {
      kind: 'compensation';
      mode: 'fixed' | 'range';
      amount: string | null;
      min: string | null;
      max: string | null;
      currency: Currency;
      payPeriod: PayPeriod;
    }
  | { kind: 'legacy'; min: string | null; max: string | null; currency: Currency };

/** The decoded fields of one public list item that the card needs. */
export interface PublicJob {
  id: string;
  title: string;
  companyName: string;
  /** Already filtered by {@link safeLogoUrl}. */
  logoUrl: string | null;
  locationLabel: string | null;
  workMode: WorkMode;
  publishedAt: string;
  /** Only public pay: `null` when the vacancy does not publish it. */
  salary: PublicSalary | null;
}

/** Card view model rendered by `components/OpenJobs.astro`. */
export interface OpenJob {
  id: string;
  href: string;
  title: string;
  company: string;
  initials: string;
  logoUrl: string | null;
  location: string | null;
  modality: string;
  salary: string | null;
  publishedAt: string;
  published: string;
}

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);
const oneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  typeof value === 'string' && (list as readonly string[]).includes(value);
const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
const money = (value: unknown): value is string => typeof value === 'string' && MONEY.test(value);
const nullableMoney = (value: unknown): value is string | null => value === null || money(value);

/** `a - b` sign for two MONEY strings, compared as decimals without floats. */
function compareMoney(a: string, b: string): number {
  const [ai = '', af = ''] = a.split('.');
  const [bi = '', bf = ''] = b.split('.');
  if (ai.length !== bi.length) return ai.length - bi.length;
  if (ai !== bi) return ai < bi ? -1 : 1;
  const fa = af.padEnd(2, '0');
  const fb = bf.padEnd(2, '0');
  return fa === fb ? 0 : fa < fb ? -1 : 1;
}

function isValidDate(value: unknown): value is string {
  if (typeof value !== 'string' || !OFFSET_DATETIME.test(value)) return false;
  const [, month, day, hour, minute, second] = value.match(/^\d{4}-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/)!.map(Number);
  if (month! < 1 || month! > 12 || day! < 1 || day! > 31 || hour! > 23 || minute! > 59 || second! > 59) return false;
  return !Number.isNaN(Date.parse(value));
}

/** Public compensation (`publicCompensationSchema`); `undefined` = malformed, `null` = not public. */
function decodeCompensation(value: unknown): PublicSalary | null | undefined {
  if (value === null || value === undefined) return null;
  if (!isObj(value)) return undefined;
  const { mode, amount, min, max, currency, pay_period: payPeriod, basis } = value;
  if (!oneOf(CURRENCIES, currency) || !oneOf(PAY_PERIODS, payPeriod) || !oneOf(BASES, basis)) return undefined;
  if (!nullableMoney(amount) || !nullableMoney(min) || !nullableMoney(max)) return undefined;
  if (mode === 'fixed') {
    if (amount === null || min !== null || max !== null) return undefined;
  } else if (mode === 'range') {
    if (amount !== null || min === null || max === null || compareMoney(min, max) > 0) return undefined;
  } else {
    return undefined;
  }
  // The public API only sends public pay; honour an explicit flag if it ever appears.
  if (value.public_visible === false) return null;
  return { kind: 'compensation', mode, amount, min, max, currency, payPeriod };
}

/** Legacy salary (`legacySalarySchema`): at least one bound. */
function decodeLegacySalary(value: unknown): PublicSalary | null | undefined {
  if (value === null || value === undefined) return null;
  if (!isObj(value)) return undefined;
  const { min, max, currency } = value;
  if (!oneOf(CURRENCIES, currency) || !nullableMoney(min) || !nullableMoney(max)) return undefined;
  if (min === null && max === null) return undefined;
  if (min !== null && max !== null && compareMoney(min, max) > 0) return undefined;
  return { kind: 'legacy', min, max, currency };
}

function decodeJob(value: unknown): PublicJob | null {
  if (!isObj(value)) return null;
  const { id, title, company, location_label: location, work_mode: workMode, published_at: publishedAt, source } = value;
  if (typeof id !== 'string' || !UUID.test(id)) return null;
  const cleanTitle = text(title);
  if (cleanTitle === null || !isObj(company)) return null;
  const companyName = text(company.name);
  if (companyName === null) return null;
  if (!oneOf(WORK_MODES, workMode) || !isValidDate(publishedAt)) return null;
  if (location !== undefined && location !== null && typeof location !== 'string') return null;

  let salary: PublicSalary | null | undefined;
  if (source === 'vacancy') salary = decodeCompensation(value.compensation);
  else if (source === 'legacy') salary = decodeLegacySalary(value.legacy_salary);
  else return null;
  if (salary === undefined) return null;

  return {
    id,
    title: cleanTitle,
    companyName,
    logoUrl: safeLogoUrl(company.logo_url),
    locationLabel: text(location),
    workMode,
    publishedAt,
    salary,
  };
}

/**
 * Decodes a `GET /v2/jobs` body. Not a list response → `[]`. Malformed and duplicate items are dropped; at most
 * {@link JOBS_LIMIT} items are kept, in API order.
 */
export function decodeJobs(body: unknown): PublicJob[] {
  return decodeList(body).jobs;
}

/** {@link decodeJobs} plus how many examined items were dropped (for the build log). */
function decodeList(body: unknown): { jobs: PublicJob[]; dropped: number } {
  if (!isObj(body) || !Array.isArray(body.items)) return { jobs: [], dropped: 0 };
  const seen = new Set<string>();
  const jobs: PublicJob[] = [];
  let dropped = 0;
  for (const raw of body.items) {
    if (jobs.length === JOBS_LIMIT) break;
    const job = decodeJob(raw);
    if (job === null || seen.has(job.id)) {
      dropped += 1;
      continue;
    }
    seen.add(job.id);
    jobs.push(job);
  }
  return { jobs, dropped };
}

/** Same labels as the vacantes app (`frontend/src/features/jobs/formatters.ts`). */
const MODALITY_LABELS: Record<WorkMode, string> = { onsite: 'Presencial', remote: 'Remoto', hybrid: 'Híbrido' };

export function formatModality(mode: WorkMode): string {
  return MODALITY_LABELS[mode];
}

const PERIOD_LABELS: Record<PayPeriod, string> = {
  hourly: 'por hora',
  weekly: 'a la semana',
  semimonthly: 'a la quincena',
  monthly: 'al mes',
  yearly: 'al año',
};

/** «$18,000» / «$52,500.50» from a MONEY string, grouped as strings (no float rounding). */
function formatMoney(value: string): string {
  const [whole = '0', fraction = ''] = value.split('.');
  const cents = fraction.padEnd(2, '0');
  return `$${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${cents === '00' ? '' : `.${cents}`}`;
}

/** «$18,000 – $22,000 MXN al mes»; legacy rows have no period («$30,000 – $45,000 MXN», «Desde …», «Hasta …»). */
export function formatSalary(salary: PublicSalary | null): string | null {
  if (salary === null) return null;
  if (salary.kind === 'compensation') {
    const amount =
      salary.mode === 'fixed'
        ? formatMoney(salary.amount!)
        : `${formatMoney(salary.min!)} – ${formatMoney(salary.max!)}`;
    return `${amount} ${salary.currency} ${PERIOD_LABELS[salary.payPeriod]}`;
  }
  if (salary.min !== null && salary.max !== null) {
    return `${formatMoney(salary.min)} – ${formatMoney(salary.max)} ${salary.currency}`;
  }
  if (salary.min !== null) return `Desde ${formatMoney(salary.min)} ${salary.currency}`;
  return `Hasta ${formatMoney(salary.max!)} ${salary.currency}`;
}

const TIME_ZONE = 'America/Mexico_City';
const dayMonth = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', timeZone: TIME_ZONE });
const dayMonthYear = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: TIME_ZONE,
});
const yearOnly = new Intl.DateTimeFormat('es-MX', { year: 'numeric', timeZone: TIME_ZONE });

/** «Publicada el 1 de diciembre» (Mexico City calendar day); the year only when it differs from `now`'s. */
export function formatPublished(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  const sameYear = yearOnly.format(date) === yearOnly.format(now);
  return `Publicada el ${(sameYear ? dayMonth : dayMonthYear).format(date)}`;
}

/** A company logo is shown only from an absolute `https:` URL without credentials; anything else → `null`. */
export function safeLogoUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value !== value.trim() || !/^https:\/\//i.test(value)) return null;
  if (/^https:\/\/[^/?#]*@/i.test(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname !== '' ? value : null;
  } catch {
    return null;
  }
}

function initials(name: string): string {
  const words = name.split(/\s+/).filter((word) => /^\p{L}/u.test(word) && word.length > 2);
  const picked = (words.length > 0 ? words : [name]).slice(0, 2).map((word) => [...word][0] ?? '');
  return picked.join('').toLocaleUpperCase('es-MX');
}

export function toOpenJob(job: PublicJob, appUrl: string, now: Date = new Date()): OpenJob {
  return {
    id: job.id,
    href: `${appUrl}/vacantes/${encodeURIComponent(job.id)}`,
    title: job.title,
    company: job.companyName,
    initials: initials(job.companyName),
    logoUrl: job.logoUrl,
    location: job.locationLabel,
    modality: formatModality(job.workMode),
    salary: formatSalary(job.salary),
    publishedAt: job.publishedAt,
    published: formatPublished(job.publishedAt, now),
  };
}

export interface LoadOptions {
  /** `PUBLIC_API_URL` (no trailing slash). */
  apiUrl: string;
  /** `PUBLIC_APP_URL` (no trailing slash), for the card links. */
  appUrl: string;
  now?: Date;
  timeoutMs?: number;
  fetch?: typeof fetch;
  /** Build-log warning sink. */
  warn?: (message: string) => void;
}

const PREFIX = '[open-jobs]';

/** Fetches and decodes the list. Never throws: every failure → `[]` and one warning. */
export async function loadOpenJobs(options: LoadOptions): Promise<OpenJob[]> {
  const { apiUrl, appUrl, now = new Date(), timeoutMs = JOBS_TIMEOUT_MS, fetch: fetchImpl = fetch } = options;
  const warn = options.warn ?? ((message: string) => console.warn(message));
  let url: string;
  try {
    url = new URL(`${apiUrl}/v2/jobs?limit=${JOBS_LIMIT}`).toString();
  } catch {
    warn(`${PREFIX} «Vacantes abiertas» hidden: invalid API URL ${JSON.stringify(apiUrl)}`);
    return [];
  }
  try {
    const response = await fetchImpl(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      warn(`${PREFIX} «Vacantes abiertas» hidden: GET ${url} answered HTTP ${response.status}`);
      return [];
    }
    const body: unknown = await response.json();
    if (!isObj(body) || !Array.isArray(body.items)) {
      warn(`${PREFIX} «Vacantes abiertas» hidden: GET ${url} returned an unexpected body`);
      return [];
    }
    const { jobs, dropped } = decodeList(body);
    if (dropped > 0) warn(`${PREFIX} dropped ${dropped} malformed or duplicate job(s) from GET ${url}`);
    return jobs.map((job) => toOpenJob(job, appUrl, now));
  } catch (error) {
    const reason =
      error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')
        ? `timed out after ${timeoutMs} ms`
        : error instanceof Error
          ? error.message
          : String(error);
    warn(`${PREFIX} «Vacantes abiertas» hidden: GET ${url} failed (${reason})`);
    return [];
  }
}

const cache = new Map<string, Promise<OpenJob[]>>();

/**
 * {@link loadOpenJobs} for the component. In a build it is memoized per API/app URL, so every page that mounts the
 * section shares one request and shows the same list; `astro dev` (`memoize: false`) fetches on each render.
 */
export function getOpenJobs(apiUrl: string, appUrl: string, { memoize = true } = {}): Promise<OpenJob[]> {
  if (!memoize) return loadOpenJobs({ apiUrl, appUrl });
  const key = `${apiUrl}\n${appUrl}`;
  let pending = cache.get(key);
  if (pending === undefined) {
    pending = loadOpenJobs({ apiUrl, appUrl });
    cache.set(key, pending);
  }
  return pending;
}
