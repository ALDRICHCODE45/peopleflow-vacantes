import type { SiteUrls } from './env';

/** The three marketing pages (L12): `/` employers, `/candidatos` search with an account, `/talento` CV without one. */
export type PageKey = 'empresas' | 'candidatos' | 'talento';
/** A page of the shell outside the three (the 404): nothing is current, the root's CTA and legal links. */
export type ShellPage = PageKey | null;

export interface Link {
  label: string;
  href: string;
}

export interface JobOption {
  href: string;
  title: string;
  description: string;
  current: boolean;
}

export interface NavModel {
  employersCurrent: boolean;
  jobs: {
    /** Path tag shown on the «Busca empleo» button on /candidatos and /talento; null elsewhere. */
    current: string | null;
    options: JobOption[];
  };
  /** «Vacantes»: the app's public board, after «Busca empleo» as on the board's own header; never current here (S8). */
  board: Link;
  signIn: Link[];
  cta: Link;
}

export interface FooterColumn {
  title: string;
  links: Array<Link & { note?: string }>;
}

export interface FooterModel {
  columns: FooterColumn[];
  legal: Link[];
}

export function pageFromPath(pathname: string): PageKey {
  const first = pathname.split('/').filter(Boolean)[0];
  if (first === 'candidatos') return 'candidatos';
  if (first === 'talento') return 'talento';
  return 'empresas';
}

/** Joins a validated base URL (no trailing slash) with an absolute path. */
export function appHref(base: string, path: `/${string}`): string {
  return `${base}${path}`;
}

const JOB_OPTIONS = [
  {
    page: 'candidatos',
    href: '/candidatos',
    title: 'Buscar empleo',
    description: 'Con registro: regístrate y postúlate a las vacantes que elijas.',
    tag: 'Con registro',
  },
  {
    page: 'talento',
    href: '/talento',
    title: 'Deja tu CV',
    description: 'Talento PeopleFlow, sin registro: podrán contactarte cuando aparezca una vacante para tu perfil.',
    tag: 'Sin registro',
  },
] as const;

export function buildNav(page: ShellPage, config: SiteUrls): NavModel {
  const app = config.appUrl;
  const cta: Record<PageKey, Link> = {
    empresas: { label: 'Empezar gratis', href: appHref(app, '/empresa/registro') },
    candidatos: { label: 'Explorar vacantes', href: appHref(app, '/vacantes') },
    talento: { label: 'Subir mi CV ›', href: config.talentUploadUrl },
  };

  return {
    employersCurrent: page === 'empresas',
    jobs: {
      current: JOB_OPTIONS.find((o) => o.page === page)?.tag ?? null,
      options: JOB_OPTIONS.map(({ href, title, description, page: optionPage }) => ({
        href,
        title,
        description,
        current: optionPage === page,
      })),
    },
    board: { label: 'Vacantes', href: appHref(app, '/vacantes') },
    signIn: [
      { label: 'Candidato', href: appHref(app, '/candidato/login') },
      { label: 'Empresa', href: appHref(app, '/empresa/login') },
    ],
    cta: cta[page ?? 'empresas'],
  };
}

/**
 * Legal: the app's current pages until the unified notice approved by the lawyers exists (L6, L8); /talento keeps
 * talento's own documents (CV data, consent, retention), served from the talento origin.
 */
function legalLinks(page: ShellPage, config: SiteUrls): Link[] {
  if (page === 'talento') {
    const talentOrigin = new URL(config.talentPanelUrl).origin;
    return [
      { label: 'Aviso de privacidad', href: `${talentOrigin}/privacidad/` },
      { label: 'Términos', href: `${talentOrigin}/terminos/` },
    ];
  }
  return [
    { label: 'Aviso de privacidad', href: appHref(config.appUrl, '/aviso-de-privacidad') },
    { label: 'Términos', href: appHref(config.appUrl, '/terminos') },
  ];
}

export function buildFooter(page: ShellPage, config: SiteUrls): FooterModel {
  const app = config.appUrl;
  return {
    columns: [
      {
        title: 'Para empresas',
        links: [
          // In-page anchors on `/`; T6b gives those sections these ids.
          { label: 'Bolsa de trabajo', href: '/#bolsa-de-trabajo' },
          { label: 'Pipeline', href: '/#pipeline' },
          { label: 'Registrar empresa', href: appHref(app, '/empresa/registro') },
          { label: 'Ingresar como empresa', href: appHref(app, '/empresa/login') },
          { label: 'Acceso a la base de talento', href: config.talentPanelUrl, note: 'Para reclutadores' },
        ],
      },
      {
        title: 'Buscar empleo',
        links: [
          { label: 'Cómo funciona', href: '/candidatos', note: 'Con registro' },
          { label: 'Vacantes', href: appHref(app, '/vacantes') },
          { label: 'Ingresar a mi perfil', href: appHref(app, '/candidato/login') },
        ],
      },
      {
        title: 'Talento PeopleFlow',
        links: [
          { label: 'Cómo funciona', href: '/talento', note: 'Sin registro' },
          { label: 'Subir mi CV', href: config.talentUploadUrl },
        ],
      },
    ],
    legal: legalLinks(page, config),
  };
}
