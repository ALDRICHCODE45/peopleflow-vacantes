import { describe, expect, it } from 'vitest';
import { STAGING_DEFAULTS } from './env';
import { buildNav, buildFooter, pageFromPath } from './nav';

const cfg = STAGING_DEFAULTS;
const APP = 'https://app.staging.peopleflow.tech';
const TALENT = 'https://talento.staging.peopleflow.tech';

describe('pageFromPath', () => {
  it.each([
    ['/', 'empresas'],
    ['', 'empresas'],
    ['/candidatos', 'candidatos'],
    ['/candidatos/', 'candidatos'],
    ['/talento/', 'talento'],
    ['/talento/index.html', 'talento'],
    ['/otra', 'empresas'],
  ] as const)('%s → %s', (path, page) => {
    expect(pageFromPath(path)).toBe(page);
  });
});

describe('buildNav', () => {
  it('offers exactly the two «Busca empleo» options with title and one line', () => {
    const nav = buildNav('empresas', cfg);
    expect(nav.jobs.options).toEqual([
      { href: '/candidatos', title: 'Buscar empleo', description: 'Con registro: regístrate y postúlate a las vacantes que elijas.', current: false },
      {
        href: '/talento',
        title: 'Deja tu CV',
        description: 'Talento PeopleFlow, sin registro: podrán contactarte cuando aparezca una vacante para tu perfil.',
        current: false,
      },
    ]);
  });

  it('links «Ingresar» to the app login of each audience', () => {
    expect(buildNav('empresas', cfg).signIn).toEqual([
      { label: 'Candidato', href: `${APP}/candidato/login` },
      { label: 'Empresa', href: `${APP}/empresa/login` },
    ]);
  });

  it('on / marks «Para empresas» and uses «Empezar gratis» → employer sign-up', () => {
    const nav = buildNav('empresas', cfg);
    expect(nav.employersCurrent).toBe(true);
    expect(nav.jobs.current).toBeNull();
    expect(nav.cta).toEqual({ label: 'Empezar gratis', href: `${APP}/empresa/registro` });
  });

  it('on /candidatos shows the current path on the button and «Explorar vacantes» → app vacancies', () => {
    const nav = buildNav('candidatos', cfg);
    expect(nav.employersCurrent).toBe(false);
    expect(nav.jobs.current).toBe('Con registro');
    expect(nav.jobs.options.map((o) => o.current)).toEqual([true, false]);
    expect(nav.cta).toEqual({ label: 'Explorar vacantes', href: `${APP}/vacantes` });
  });

  it('on /talento shows «Sin registro» and «Subir mi CV ›» → talent upload', () => {
    const nav = buildNav('talento', cfg);
    expect(nav.jobs.current).toBe('Sin registro');
    expect(nav.jobs.options.map((o) => o.current)).toEqual([false, true]);
    expect(nav.cta).toEqual({ label: 'Subir mi CV ›', href: `${TALENT}/sube-tu-cv/` });
  });

  it('on a page outside the three (404) marks nothing current and keeps the employer CTA of the root', () => {
    const nav = buildNav(null, cfg);
    expect(nav.employersCurrent).toBe(false);
    expect(nav.jobs.current).toBeNull();
    expect(nav.jobs.options.every((o) => !o.current)).toBe(true);
    expect(nav.cta).toEqual({ label: 'Empezar gratis', href: `${APP}/empresa/registro` });
    expect(buildFooter(null, cfg).legal.map((l) => l.href)).toEqual([`${APP}/aviso-de-privacidad`, `${APP}/terminos`]);
  });

  it.each(['empresas', 'candidatos', 'talento', null] as const)(
    'on %s offers «Vacantes» → the app board, never current (the board marks it, S8)',
    (page) => {
      expect(buildNav(page, cfg).board).toStrictEqual({ label: 'Vacantes', href: `${APP}/vacantes` });
    },
  );

  describe('phone menu (S11, L27 «Barra en sitio: Sí, en los dos»: the board\'s phone list)', () => {
    const board = { key: 'board', label: 'Vacantes', href: `${APP}/vacantes`, current: false };
    const jobs = { key: 'jobs', label: 'Buscar empleo', href: '/candidatos', note: 'Con registro', current: false };
    const talent = { key: 'talent', label: 'Deja tu CV', href: '/talento', note: 'Sin registro', current: false };
    const employers = { key: 'employers', label: 'Para empresas', href: '/', chevron: true, current: false };

    it('lists Vacantes · Buscar empleo · Deja tu CV · Para empresas, in the board\'s order, labels and notes', () => {
      expect(buildNav(null, cfg).phone).toStrictEqual([board, jobs, talent, employers]);
    });

    it('on / marks «Para empresas» (the board marks «Vacantes» the same way)', () => {
      expect(buildNav('empresas', cfg).phone).toStrictEqual([board, jobs, talent, { ...employers, current: true }]);
    });

    it('on /candidatos marks «Buscar empleo» (it links to /candidatos)', () => {
      expect(buildNav('candidatos', cfg).phone).toStrictEqual([board, { ...jobs, current: true }, talent, employers]);
    });

    it('on /talento marks «Deja tu CV» (it links to /talento)', () => {
      expect(buildNav('talento', cfg).phone).toStrictEqual([board, jobs, { ...talent, current: true }, employers]);
    });

    it('on a page outside the three (404) marks nothing', () => {
      expect(buildNav(null, cfg).phone.every((item) => !item.current)).toBe(true);
    });

    it('never marks «Vacantes» on the site (S8)', () => {
      for (const page of ['empresas', 'candidatos', 'talento', null] as const) {
        expect(buildNav(page, cfg).phone[0]).toStrictEqual(board);
      }
    });
  });

  it('follows a custom app URL with a base path', () => {
    const nav = buildNav('empresas', { ...cfg, appUrl: 'http://localhost:3000/app' });
    expect(nav.cta.href).toBe('http://localhost:3000/app/empresa/registro');
    expect(nav.board.href).toBe('http://localhost:3000/app/vacantes');
  });
});

describe('buildFooter', () => {
  it('has no «Para personas» column', () => {
    const footer = buildFooter('empresas', cfg);
    expect(footer.columns.map((c) => c.title)).toEqual(['Para empresas', 'Buscar empleo', 'Talento PeopleFlow']);
    expect(JSON.stringify(footer)).not.toMatch(/para personas/i);
  });

  it('points the legal links to the app legal pages', () => {
    expect(buildFooter('empresas', cfg).legal).toEqual([
      { label: 'Aviso de privacidad', href: `${APP}/aviso-de-privacidad` },
      { label: 'Términos', href: `${APP}/terminos` },
    ]);
    expect(buildFooter('candidatos', cfg).legal[0]?.href).toBe(`${APP}/aviso-de-privacidad`);
  });

  it('on /talento keeps talento’s own legal pages', () => {
    expect(buildFooter('talento', cfg).legal).toEqual([
      { label: 'Aviso de privacidad', href: `${TALENT}/privacidad/` },
      { label: 'Términos', href: `${TALENT}/terminos/` },
    ]);
  });

  it('wires the cross-app links from config', () => {
    const hrefs = buildFooter('empresas', cfg).columns.flatMap((c) => c.links.map((l) => l.href));
    expect(hrefs).toEqual(
      expect.arrayContaining([
        `${APP}/empresa/registro`,
        `${APP}/empresa/login`,
        `${TALENT}/panel/`,
        '/candidatos',
        `${APP}/vacantes`,
        `${APP}/candidato/login`,
        '/talento',
        `${TALENT}/sube-tu-cv/`,
      ]),
    );
  });
});
