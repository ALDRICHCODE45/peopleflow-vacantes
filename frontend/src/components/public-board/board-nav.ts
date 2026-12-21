import { AUTH_PATHS } from "@/components/auth/sign-in/routes";
import { MARKETING_SITE_URL } from "@/lib/marketing-site";
import { TALENT_PANEL_URL, TALENT_UPLOAD_URL } from "@/lib/talent-site";

/**
 * The marketing site's header and footer seen from the public board (odd/tasks/public-board-chrome.md S6, L14): the same
 * labels, order and descriptions as marketing/src/lib/nav.ts `buildNav` / `buildFooter` (keep them in sync), including
 * «Vacantes» after «Busca empleo» (S8: the site links it too, never current there; here it is the current item). No
 * audience switch and no «Crear cuenta»: sign-up lives inside «Ingresar ▾»'s flows. Static data only: nothing here
 * depends on the viewer, so the HTML can be cached (S7).
 *
 * Links: marketing paths go to MARKETING_SITE_URL; the app's own pages stay relative; Talento pages use their URLs.
 */
export function siteHref(path: string, base: string = MARKETING_SITE_URL): string {
  return /^https?:\/\//i.test(base) ? new URL(path, base).href : base;
}

export type BoardLink = { label: string; href: string };
export type BoardJobOption = { title: string; href: string; description: string };

export const BOARD_NAV = {
  employers: { label: "Para empresas", href: siteHref(""), description: "Publica vacantes y gestiona tu pipeline" },
  jobs: {
    label: "Busca empleo",
    options: [
      { title: "Buscar empleo", href: siteHref("candidatos"), description: "Con registro: regístrate y postúlate a las vacantes que elijas." },
      { title: "Deja tu CV", href: siteHref("talento"), description: "Talento PeopleFlow, sin registro: podrán contactarte cuando aparezca una vacante para tu perfil." },
    ] satisfies BoardJobOption[],
  },
  board: { label: "Vacantes", href: "/vacantes" },
  signIn: [
    { label: "Candidato", href: AUTH_PATHS.candidate.login },
    { label: "Empresa", href: AUTH_PATHS.employer.login },
  ] satisfies BoardLink[],
} as const;

export type BoardFooterColumn = { title: string; links: Array<BoardLink & { note?: string }> };

export const BOARD_FOOTER: { tagline: string; columns: BoardFooterColumn[]; legal: BoardLink[] } = {
  tagline: "De la vacante publicada en la bolsa al candidato contratado en tu pipeline — un solo ecosistema.",
  columns: [
    {
      title: "Para empresas",
      links: [
        { label: "Bolsa de trabajo", href: siteHref("#bolsa-de-trabajo") },
        { label: "Pipeline", href: siteHref("#pipeline") },
        { label: "Registrar empresa", href: AUTH_PATHS.employer.signUp },
        { label: "Ingresar como empresa", href: AUTH_PATHS.employer.login },
        { label: "Acceso a la base de talento", href: TALENT_PANEL_URL, note: "Para reclutadores" },
      ],
    },
    {
      title: "Buscar empleo",
      links: [
        { label: "Cómo funciona", href: siteHref("candidatos"), note: "Con registro" },
        { label: "Vacantes", href: "/vacantes" },
        { label: "Ingresar a mi perfil", href: AUTH_PATHS.candidate.login },
      ],
    },
    {
      title: "Talento PeopleFlow",
      links: [
        { label: "Cómo funciona", href: siteHref("talento"), note: "Sin registro" },
        { label: "Subir mi CV", href: TALENT_UPLOAD_URL },
      ],
    },
  ],
  // The app's legal pages (the site links the same ones, marketing/src/lib/nav.ts `legalLinks`).
  legal: [
    { label: "Aviso de privacidad", href: "/aviso-de-privacidad" },
    { label: "Términos", href: "/terminos" },
  ],
};
