# Public board on mobile — audit and research (2026-12-18)

User (verbatim): «La vdd me gusta el resultado, lo unico es que estoy viendo la version mobile.. y la vdd es que no me convence
del todo, investiga los patrones de ux/ui mas utilizados para este tipo de situaciones, recuerda que al final de cuentas la
mayoria ingresa desde un celular»

## Measured audit (live, 390×844, mobile context, dark = light)

| Element | y (px) | Note |
|---|---|---|
| Header capsule | 0–74 | floating; logo 112×40 |
| Eyebrow «BOLSA DE TRABAJO» | 110 | |
| h1 (40 px, 2 lines) | 141–219 | 78 px |
| Subtitle | 236–289 | 53 px |
| Search + Filtros | 308–352 | input 213×44 |
| «0 vacantes con tu búsqueda» | 372 | count #1 |
| Modality segment | 408–456 | buttons 40 px tall |
| «0 vacantes» | 472 | count #2 (a third sr-only at 109) |
| First result / empty card | 508 | 60 % of the viewport before content |

- Sticky search bar on scroll: 67 px, full width.
- Tap targets < 44 px: segment 40, empty-state CTAs 214×40, logo 40, footer links 35, legal 36.
- No overflow at default text size at 390/375/360. With text at 115 % (Android large text) at 360: segment needs 350 of 314 px →
  page overflows to 373 px; placeholder truncated; content starts at y=569 (WCAG 1.4.10 Reflow).
- Menu: absolutely positioned NAV 350×534 with its own scroll; body not locked (page scrolls behind); 4 cards 64–116 px with long
  descriptions plus «Candidato | Empresa»; 666 px tall at 115 % text.

## Benchmark (390×844, results for «ventas»)

| Product | Big h1? | Search | Filters | Count | 1st result y |
|---|---|---|---|---|---|
| Indeed MX | No (14 px h1) | 2 stacked fields (what/where) | icon + scrolling chips 44 px | once | ≈262 |
| OCC | No (h1 = count) | 1 capsule → 2-field search on tap | scrolling dropdown chips | once + sort | ≈297 |
| Computrabajo | No | 2 fields | icon + scrolling chips, sticky 63 px | once + sort | ≈305 |
| Glassdoor | No | 1 capsule + filter icon, sticky 72 px | chips | once + sort | ≈300 |
| Bumeran | No | 1 field | icon with badge + «Crear alerta» | once | ≈286 |
| Get on Board | 24 px h1 + paragraph | 1 field + Buscar | «Filtros» sticky 54 px with count | once | ≈378 |
| LinkedIn (guest) | count 16 px | 1 capsule | chips | once | ≈420 (login modal) |

Homes carry the brand (OCC 3-line h1, search at 352; Indeed search before the hero at 64); results pages don't.
Get on Board filter drawer: full screen, «Ordenar» first, per-option counts, fixed «Ver 963 empleos». Menus: OCC full-screen simple
list; Get on Board full drawer with accordions + Ingresar + language + theme; Computrabajo/Bumeran bottom tab bar.

## Evidence
- Content before navigation on mobile (LukeW, lukew.com/mobilefirst/06-chapter-4).
- Search bar as primary focus at top; expands on focus (Material 3 search guidelines).
- Small, partially persistent sticky headers (nngroup.com/articles/sticky-headers).
- Batch filtering with Apply on mobile; total always visible (nngroup applying-filters, mobile-faceted-search).
- Applied-filter summary; 28 % of sites lack it (baymard how-to-design-applied-filters).
- Chips for quick filters in result lists, single-select allowed (Material 3 chips); bottom sheet starts ≤ 50 % (M3 sheets).
- «Load more» + lazy loading beats pagination/infinite scroll (Baymard via Smashing 2016; nngroup infinite-scrolling-tips).
- Hidden navigation halves discoverability; combined nav better (nngroup hamburger-menus).
- Empty states: status, learning cues, direct paths (nngroup empty-state-interface-design).
- Targets 44×44 CSS px (WCAG 2.5.5).

## Principles
1. Results within the first ~300 px; chrome above the first result ≤ ⅓ of the viewport.
2. One control per concept: one count, one filter row that adapts to width (scrolling chips, never fixed width), an applied-filter
   summary.
3. Real modal surfaces (menu, filters) that lock scroll and have a fixed CTA; every target ≥ 44 px.

## Directions (desktop unchanged)
1. «Compacto con marca» (recommended): 56 px header; Side Rays as a ~200 px backdrop behind header + one-line 24–28 px h1 (no
   eyebrow/subtitle); 48 px search capsule at y≈130; scrolling 44 px chips «Filtros (n)» · Presencial · Híbrido · Remoto (no
   «Todas»); one line «N vacantes · Recientes ▾»; first result y≈300; on scroll only the search capsule reappears on scroll-up.
2. «Utilidad pura» (Indeed/OCC): no visible display h1 (14–16 px h1 with the count), 2-field search (Puesto / Ciudad o estado +
   Remoto), chips; first result y≈260; brand only in the header.
3. «Búsqueda a pantalla completa»: compact hero + capsule that opens a full-screen search view (recents, suggestions, modality);
   filters in a 50 %→full bottom sheet with «Ver N vacantes».
Common: menu as a full-screen drawer/sheet with scroll lock and a simple 48 px list (Vacantes, Deja tu CV, Para empresas), one row
«Ingresar: Candidato / Empresa», theme inside the menu; empty state one-line title + one support line, primary and secondary
44 px actions (job alerts only if the product has them — today it doesn't), «Ver más vacantes» instead of infinite scroll.

## Open
- Whether the user's phone uses large text (3-line h1 and overflow reproduced only at 115 % text).
- WTTJ and LinkedIn results not compared.
