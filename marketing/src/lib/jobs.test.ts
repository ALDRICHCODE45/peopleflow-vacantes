/**
 * «Vacantes abiertas» (T6d): decode of `GET /v2/jobs` (shape of `publicJobsListSchema` in
 * frontend/src/features/jobs/schemas.ts), card formatters, and the never-throw build-time fetch.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  JOBS_LIMIT,
  decodeJobs,
  formatModality,
  formatPublished,
  formatSalary,
  loadOpenJobs,
  safeLogoUrl,
  toOpenJob,
  type PublicJob,
} from './jobs';

const fixture: { items: Record<string, unknown>[] } = JSON.parse(
  readFileSync(join(import.meta.dirname, '__fixtures__/jobs-v2.json'), 'utf8'),
);
const APP = 'https://app.staging.peopleflow.tech';
const API = 'https://api.staging.peopleflow.tech';
const NOW = new Date('2026-12-14T18:00:00Z');
const item = (index: number) => structuredClone(fixture.items[index]!);
const clone = (value: unknown) => structuredClone(value) as Record<string, unknown>;
const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' }, ...init });

describe('decodeJobs', () => {
  it('keeps the six valid fixture items in API order and drops the malformed and duplicate ones', () => {
    const jobs = decodeJobs(fixture);
    expect(jobs.map((job) => job.title)).toEqual([
      'Ejecutiva de atención a clientes',
      'Desarrollador backend Go',
      'Auxiliar de almacén',
      'Ingeniera frontend',
      'Analista de nóminas',
      'Chofer repartidor',
    ]);
  });

  it('reads the fields the card needs', () => {
    const [first] = decodeJobs(fixture);
    expect(first).toEqual({
      id: '0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d92',
      title: 'Ejecutiva de atención a clientes',
      companyName: 'Grupo Altavista',
      logoUrl: 'https://app.staging.peopleflow.tech/brand/peopleflow-mark-dark.png',
      locationLabel: 'Guadalajara, Jalisco',
      workMode: 'hybrid',
      publishedAt: '2026-12-01T18:00:00.000000Z',
      salary: { kind: 'compensation', mode: 'range', amount: null, min: '18000.00', max: '22000.00', currency: 'MXN', payPeriod: 'monthly' },
    });
  });

  it('returns [] for anything that is not a list response', () => {
    for (const body of [null, undefined, 'items', 42, [], {}, { items: null }, { items: {} }]) {
      expect(decodeJobs(body)).toEqual([]);
    }
  });

  it('caps the list at the requested limit', () => {
    const items = Array.from({ length: 14 }, (_, i) => ({
      ...item(2),
      id: `0198f5a2-7c1b-7ddd-9c2e-${String(i).padStart(12, '0')}`,
    }));
    expect(decodeJobs({ items })).toHaveLength(JOBS_LIMIT);
  });

  it('tolerates unknown extra fields (forward compatible)', () => {
    const extra = { ...item(2), new_field: true, company: { ...clone(item(2).company), verified: true } };
    expect(decodeJobs({ items: [extra] })).toHaveLength(1);
  });

  const broken: Record<string, (job: Record<string, unknown>) => void> = {
    'missing id': (job) => delete job.id,
    'blank title': (job) => (job.title = '   '),
    'title not a string': (job) => (job.title = 7),
    'missing company': (job) => delete job.company,
    'blank company name': (job) => (job.company = { ...clone(job.company), name: '' }),
    'unknown work mode': (job) => (job.work_mode = 'flexible'),
    'missing published_at': (job) => delete job.published_at,
    'published_at without offset': (job) => (job.published_at = '2026-12-01T18:00:00'),
    'published_at not a date': (job) => (job.published_at = '2026-13-45T99:00:00Z'),
    'location_label not a string': (job) => (job.location_label = 12),
    'unknown source': (job) => (job.source = 'scraped'),
    'compensation with a bad amount': (job) =>
      (job.compensation = { mode: 'fixed', amount: '1,000', min: null, max: null, currency: 'MXN', pay_period: 'monthly', basis: 'gross' }),
    'compensation with an unknown currency': (job) =>
      (job.compensation = { mode: 'fixed', amount: '1000', min: null, max: null, currency: 'EUR', pay_period: 'monthly', basis: 'gross' }),
    'compensation with an unknown period': (job) =>
      (job.compensation = { mode: 'fixed', amount: '1000', min: null, max: null, currency: 'MXN', pay_period: 'daily', basis: 'gross' }),
    'incomplete range': (job) =>
      (job.compensation = { mode: 'range', amount: null, min: '1000', max: null, currency: 'MXN', pay_period: 'monthly', basis: 'gross' }),
    'inverted range': (job) =>
      (job.compensation = { mode: 'range', amount: null, min: '2000', max: '1000.5', currency: 'MXN', pay_period: 'monthly', basis: 'gross' }),
    'fixed with min/max': (job) =>
      (job.compensation = { mode: 'fixed', amount: '1000', min: '1000', max: null, currency: 'MXN', pay_period: 'monthly', basis: 'gross' }),
  };
  for (const [name, mutate] of Object.entries(broken)) {
    it(`drops an item with ${name}`, () => {
      const job = item(0);
      mutate(job);
      expect(decodeJobs({ items: [job, item(2)] }).map((j) => j.title)).toEqual(['Auxiliar de almacén']);
    });
  }

  it('drops a legacy item with an empty or malformed legacy_salary', () => {
    const empty = { ...item(3), legacy_salary: { min: null, max: null, currency: 'MXN' } };
    const bad = { ...item(3), legacy_salary: { min: '-5', max: null, currency: 'MXN' } };
    expect(decodeJobs({ items: [empty, bad] })).toEqual([]);
  });

  it('never shows a compensation the API marks as not public', () => {
    const job = item(0);
    job.compensation = { ...clone(job.compensation), public_visible: false };
    expect(decodeJobs({ items: [job] })[0]?.salary).toBeNull();
  });
});

describe('formatModality', () => {
  it('uses the vacantes labels', () => {
    expect(formatModality('onsite')).toBe('Presencial');
    expect(formatModality('remote')).toBe('Remoto');
    expect(formatModality('hybrid')).toBe('Híbrido');
  });
});

describe('formatSalary', () => {
  const salaries = () => decodeJobs(fixture).map((job) => formatSalary(job.salary));

  it('formats public ranges, fixed amounts and legacy salaries in es-MX, never through floats', () => {
    expect(salaries()).toEqual([
      '$18,000 – $22,000 MXN al mes',
      '$52,500.50 MXN al mes',
      null,
      '$30,000 – $45,000 MXN',
      'Desde $15,000 MXN',
      '$4,200 – $4,800 MXN a la semana',
    ]);
  });

  it('covers every pay period and keeps 12-digit amounts exact', () => {
    const base = { kind: 'compensation', mode: 'fixed', min: null, max: null, currency: 'USD' } as const;
    expect(formatSalary({ ...base, amount: '999999999999.99', payPeriod: 'yearly' })).toBe('$999,999,999,999.99 USD al año');
    expect(formatSalary({ ...base, amount: '150', payPeriod: 'hourly' })).toBe('$150 USD por hora');
    expect(formatSalary({ ...base, amount: '9000.00', payPeriod: 'semimonthly' })).toBe('$9,000 USD a la quincena');
    expect(formatSalary({ kind: 'legacy', min: null, max: '20000.00', currency: 'MXN' })).toBe('Hasta $20,000 MXN');
  });
});

describe('formatPublished', () => {
  it('uses the Mexico City calendar day, without the year when it is the current one', () => {
    expect(formatPublished('2026-12-01T18:00:00Z', NOW)).toBe('Publicada el 1 de diciembre');
    // 05:30 UTC on Dec 1 is still Nov 30 in Mexico City.
    expect(formatPublished('2026-12-01T05:30:00Z', NOW)).toBe('Publicada el 30 de noviembre');
    expect(formatPublished('2026-12-05T09:15:00-06:00', NOW)).toBe('Publicada el 5 de diciembre');
  });

  it('adds the year for an older publication', () => {
    expect(formatPublished('2025-11-20T17:00:00Z', NOW)).toBe('Publicada el 20 de noviembre de 2025');
  });
});

describe('safeLogoUrl', () => {
  it('keeps only absolute https URLs without credentials', () => {
    expect(safeLogoUrl('https://cdn.example.com/logo.png')).toBe('https://cdn.example.com/logo.png');
    for (const bad of [
      null,
      undefined,
      42,
      '',
      'http://cdn.example.com/logo.png',
      '//cdn.example.com/logo.png',
      '/logo.png',
      'data:image/png;base64,AAAA',
      'javascript:alert(1)',
      'https://user:pass@cdn.example.com/logo.png',
      'https://@cdn.example.com/logo.png',
      ' https://cdn.example.com/logo.png',
      'https://',
    ]) {
      expect(safeLogoUrl(bad)).toBeNull();
    }
  });
});

describe('toOpenJob', () => {
  it('builds the card view model linking to the vacancy detail on the app', () => {
    const [first, second] = decodeJobs(fixture) as [PublicJob, PublicJob];
    expect(toOpenJob(first, APP, NOW)).toEqual({
      id: '0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d92',
      href: 'https://app.staging.peopleflow.tech/vacantes/0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d92',
      title: 'Ejecutiva de atención a clientes',
      company: 'Grupo Altavista',
      initials: 'GA',
      logoUrl: 'https://app.staging.peopleflow.tech/brand/peopleflow-mark-dark.png',
      location: 'Guadalajara, Jalisco',
      modality: 'Híbrido',
      salary: '$18,000 – $22,000 MXN al mes',
      publishedAt: '2026-12-01T18:00:00.000000Z',
      published: 'Publicada el 1 de diciembre',
    });
    expect(toOpenJob(second, APP, NOW)).toMatchObject({ logoUrl: null, location: null, initials: 'NS' });
  });
});

describe('loadOpenJobs', () => {
  const run = (fetchImpl: typeof fetch, timeoutMs?: number) => {
    const warn = vi.fn();
    const result = loadOpenJobs({ apiUrl: API, appUrl: APP, now: NOW, fetch: fetchImpl, warn, timeoutMs });
    return { result, warn };
  };

  it('requests /v2/jobs?limit=10 as JSON and returns the decoded cards', async () => {
    const fetchMock = vi.fn(async () => json(fixture));
    const { result, warn } = run(fetchMock as unknown as typeof fetch);
    const jobs = await result;
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${API}/v2/jobs?limit=10`);
    expect(new Headers(init.headers).get('accept')).toBe('application/json');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(jobs).toHaveLength(6);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('dropped 5'));
  });

  it('returns [] without a warning for an empty list (staging today)', async () => {
    const { result, warn } = run((async () => json({ items: [], next_cursor: null, total: { count: 0, capped: false } })) as typeof fetch);
    expect(await result).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  const failures: Record<string, () => Promise<Response>> = {
    'a network error': async () => {
      throw new TypeError('fetch failed');
    },
    'an HTTP 500': async () => json({ code: 'internal' }, { status: 500 }),
    'an HTTP 404': async () => json({ code: 'not_found' }, { status: 404 }),
    'invalid JSON': async () => new Response('<html>', { status: 200 }),
    'a non-list body': async () => json({ data: [] }),
  };
  for (const [name, impl] of Object.entries(failures)) {
    it(`returns [] and warns on ${name}`, async () => {
      const { result, warn } = run(impl as typeof fetch);
      expect(await result).toEqual([]);
      expect(warn).toHaveBeenCalledOnce();
    });
  }

  it('aborts and returns [] after the timeout', async () => {
    const hang = ((_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      })) as typeof fetch;
    const { result, warn } = run(hang, 20);
    expect(await result).toEqual([]);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/timed out|abort/i));
  });

  it('returns [] when the API URL is unusable', async () => {
    const warn = vi.fn();
    const fetchMock = vi.fn();
    expect(await loadOpenJobs({ apiUrl: '', appUrl: APP, fetch: fetchMock as unknown as typeof fetch, warn })).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledOnce();
  });
});

describe('OpenJobs.astro', () => {
  const source = readFileSync(join(import.meta.dirname, '../components/OpenJobs.astro'), 'utf8');

  it('renders the whole section only when there is at least one job', () => {
    const template = source.replace(/^---[\s\S]*?---/, '').replace(/<style>[\s\S]*<\/style>/, '').trim();
    expect(template).toMatch(/^\{jobs\.length > 0 && \(\s*<section/);
    expect(template.endsWith(')}')).toBe(true);
  });

  it('links «Ver todas las vacantes» to the app list', () => {
    expect(source).toContain("appHref(config.appUrl, '/vacantes')");
    expect(source).toContain('Ver todas las vacantes');
  });
});
