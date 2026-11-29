# Research report: redesigning the /vacantes filters and layout (T1)

## Gaps in what I could retrieve

- **Blocked pages.** OCC (403), Computrabajo (403), Indeed (403), LinkedIn job search (429) and Remote OK (too many redirects) all refused automated fetches. For those boards I only have help pages and search snippets. The current live layouts should be checked in the T2 Playwright audit.
- **Dribbble and Mobbin.** Dribbble shot pages returned no readable content, so the shot URLs below come from search results and their descriptions are the indexed text, not something I looked at. Mobbin screens are behind a login, so I only saw their titles.
- **Paywalled Baymard guidelines.** Baymard guidelines #488 and #1125 are premium. I quote only the public articles.

---

## 1. Filter layouts when there are many facets (~15)

**Baymard: horizontal toolbars break down above 6–8 filter types.** From [baymard.com/research-articles/horizontal-filtering-sorting-design](https://baymard.com/research-articles/horizontal-filtering-sorting-design):
- Horizontal toolbars are "unsuitable for more than 6–8 filter types".
- In a toolbar, "filter options within each filter type are not visible by default", which makes it harder to see the catalog's scope.
- "All Filters" buttons "were overlooked by some participants".
- On the other side: "sidebar filtering interfaces are a proven and familiar implementation", while horizontal bars "can work well when products only need a small number of filter types" and "free up horizontal space".
- In 2024 Baymard downgraded its advice to "be cautious if implementing horizontal filtering toolbars (consider sidebar filtering instead)" ([product-finding-2024-launch](https://baymard.com/research-articles/product-finding-2024-launch)).

**Baymard: collapse and truncate rather than add scroll areas.**
- [Truncation design](https://baymard.com/research-articles/truncation-design): "Inline scroll areas cause a myriad of usability issues… truncated lists performed better". Show "up to 10 values before truncating"; at "15+ options" problems start. The "Ver más" link needs its own link style, extra padding and a fade on the last visible value.
- [Ecommerce filter UI](https://baymard.com/blog/ecommerce-filter-ui): "Less important filter groups… can be collapsed by default, while key ones… remain open". "Prioritize the 5–10 attributes most relevant… and collapse or hide the rest."

**NN/g: definitions and the mobile tray.**
- [Filters vs facets](https://www.nngroup.com/articles/filters-vs-facets/): filters "exclude items that don't meet certain criteria". Faceted navigation "extends the idea… into a complex structure that attempts to describe all the different aspects". PeopleFlow's ~15 attributes make this a faceted system.
- [Mobile tray](https://www.nngroup.com/articles/mobile-faceted-search/): facet controls and results should be shown at the same time. In a tray overlay, "the total number of results is always visible".

**What other products do:**
- **Airbnb** ([TYPENORM teardown](https://typenorm.com/articles/airbnb-ux-teardown)) uses a hybrid: quick-filter chips under the search bar, and a long dialog that "scrolls inside a fixed frame, with **Clear all** and a black results button pinned to its footer". Applied filters come back as chips: "**Filters** with a badge of 3, then **Wifi**, **Up to R$3,000**…". The teardown also flags a label mismatch: "The dialog called the choice *Home*; the chip calls it *Entire home*." Labels should stay identical between the dialog and the chips.
- **LinkedIn** ([help page](https://www.linkedin.com/help/linkedin/answer/a507441/filter-and-sort-job-search-results); [hidejobs](https://hidejobs.com/learn/linkedin-job-search-filters)) has about 8 filters: Date posted, Company, Experience level, Employment type, Remote, Easy Apply, In network, Under 10 applicants. AI search adds "suggested filters [that] appear right under the search bar". This is a small set in a top bar, below Baymard's 6–8 threshold.
- **Indeed** ([help](https://www.indeed.com/help/job-seekers/articles/204488950-improving-your-job-searches-tips-and-help)) also uses a short set: Pay, Job type, Remote, Date posted, which appear after a search. The top-bar dropdown style is my inference; I couldn't verify it directly.
- **Glassdoor**: secondary sources only. A "Filter icon next to the search bar" opens remote, rating, salary and similar options ([bestjobsearchapps](https://bestjobsearchapps.com/articles/en/glassdoor-remote-job-filters-explained)).
- **Wellfound** (fetched): the cards carry the facets inline ("Remote only • United States • $45k – $55k • yesterday"). I couldn't see the filter UI.
- **We Work Remotely** (fetched): browsing is mostly by category and type pages (Full-Time, Contract), with very few facets.
- **OCC and Computrabajo**: snippets only. A user guide describes Computrabajo as having a "barra lateral de filtros… fecha de publicación, salario y modalidad" ([esdocs guide](https://esdocs.com/doc/917484/gu%C3%ADa-para-usuarios)); I could not verify this firsthand.
- **Linear** ([docs/filters](https://linear.app/docs/filters)): "As filters are applied, the issue list updates", and "applied filters are also reflected in the browser URL". You add filters from a menu.
- **Shopify Polaris Filters** ([source](https://github.com/Shopify/polaris/blob/main/polaris-react/src/components/Filters/Filters.tsx)): "Shortcut filters are pinned to the front of the bar". "Applied filters… are rendered as filter pills."

**Conclusion.** With ~15 facets, putting every filter in a horizontal bar goes against Baymard. The two layouts with evidence behind them are:

- **(A) Hybrid.** A small set of pinned quick filters in a bar (fewer than 6), plus a «Todos los filtros» drawer or dialog with a pinned footer (Airbnb, Polaris).
- **(B) Sticky sidebar.** Collapsed sections and truncated option lists (Baymard's default).

For (A), the drawer button has to be very prominent, because Baymard found these buttons get overlooked. Give it an icon, a label and a count badge, and place it first or last in the bar, not hidden.

## 2. Live filtering vs an «Aplicar filtros» button

**NN/g** ([applying-filters](https://www.nngroup.com/articles/applying-filters/)):
- Interactive filtering is fine when results appear "less than one second after each filter".
- "If however your site is likely to be slow at least occasionally, then the batch filtering can save users some wait time."
- On mobile they recommend batch, because "waiting for four page loads for a complex query involving four filter values increases interaction cost too much".
- There is a middle option: "update results based on the time since the last selection… (1–2 seconds)".
- On scroll: don't jump to the top while the user is still filtering, and avoid "a blank screen next to the filters".

**Baymard** ([filter-ui](https://baymard.com/blog/ecommerce-filter-ui)): on mobile, "filters should require a deliberate apply action… Always include a prominent 'Show X Results' button", and the call to action "should dynamically update the result count". Airbnb does exactly this ("Show 666 homes" → "Show 657 homes" before anything is applied).

**Accessibility:**
- WCAG 4.1.3 Status Messages (AA) applies here. Use `role="status"` (an implicit polite live region) for the count ([accessible-data-interfaces](https://www.accessible-data-interfaces.com/core-aria-keyboard-navigation-for-data-uis/accessible-filtering-and-faceted-search/announcing-filter-result-counts-with-aria-live/)).
- GOV.UK learned two things the hard way ([blog](https://technology.blog.gov.uk/2014/08/14/improving-accessibility-on-gov-uk-search/)). Wrapping the whole result list in a live region made screen readers read every result, so announce only the count. And "the enclosing div must stay on the page while the contents are swapped", so the live region can't be re-rendered.
- Don't move focus to the results ([atomica11y](https://www.atomica11y.com/accessible-web/filter/)).

**What this means for PeopleFlow's server-rendered, URL-owned filters:**
- **Desktop.** Single-choice controls (modality, sort, selects, checkboxes) should update live, each change replacing the URL. Use a non-blocking transition, keep the scroll position and reset `pagina` to 1. Show a pending state, such as dimming the list and a thin progress bar, instead of a blank list.
- **Number fields** (salary min/max) should commit on Enter or blur, or after a ~800 ms debounce.
- **Mobile sheet.** Keep a batch footer: «Ver N vacantes», or «Aplicar» if no count-preview endpoint exists. I didn't see whether `/v2/jobs` can return just a count; that's for T2 or a code check.
- **Live region.** Keep one persistent `role="status"` element announcing «N vacantes encontradas».
- **Speed check.** This depends on latency. NN/g's threshold is under 1 s, so T2 should time real navigations.

## 3. How applied filters are shown

- **Overview row.** Baymard ([applied filters](https://baymard.com/research-articles/how-to-design-applied-filters)) reports that 28% of sites show no overview, which leaves users with "no obvious and immediate confirmation", "not having a quick way to remove filters", and no "context for the product list". Good examples have "a clear 'x'… and… 'Clear all'". The overview works well "below a horizontal filtering toolbar" because "all filtering features can be concentrated in one place".
- **Placement.** If the row is stacked above the sidebar, it can push the filter panel down.
- **Counts per option.** Show "Blue (34)" style counts; Baymard calls this "one of the single highest-impact improvements" ([filter-ui](https://baymard.com/blog/ecommerce-filter-ui)). This needs facet counts from the API, which I haven't verified exist.
- **Selected state.** Material 3 shows selection "through changes to surface color", with a check mark as the indicator ([M3 selection](https://m3.material.io/components/chips)). Segmented buttons are for "two to five items" ([M3](https://m3.material.io/components/segmented-buttons/overview)), which fits the four modality options. WCAG 1.4.1 requires a cue other than color: a check icon, a heavier weight, or a border.

**Pitfalls to avoid:**
1. **Duplicated state** (Image#16): the chip barely changes and a separate «Modalidad: Híbrido ×» badge appears. A control that is visible in the bar should be its own indicator, so don't echo it as another chip. A popover chip should show its value inside itself («Salario: desde $20k ▾» with a filled tint and a ×).
2. **Chips that don't look selected.** Changing only the border or text color is too weak.
3. **Labels that drift** between the panel and the chips (the Airbnb example above).

## 4. Keeping the filter column from outrunning the list (S4)

**CSS** ([MDN position](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/position)):

```css
.filters {
  position: sticky;
  top: <header>;
  max-height: calc(100dvh - <header> - gap);
  overflow-y: auto;
  align-self: start;
}
```

- No ancestor can have `overflow: hidden`.
- A sidebar with its own scroll is a whole-panel scroll area, not a per-list one, but it still conflicts somewhat with Baymard's warning about inline scroll. Reduce the conflict by collapsing sections so the panel rarely overflows.

**Desktop, 1440 px:**
- Content area of about 1200–1280 px.
- Under (B): a 280–300 px sticky sidebar plus the cards column.
- Under (A): no sidebar. Full-width cards, or a two-column grid if the cards allow it. Because nothing tall sits beside the list, the page ends at the pager, which fixes S4 completely.

**Phone, 390 px:**
- A compact sticky bar with search, a «Filtros (n)» button and a sort control.
- Modality as a horizontally scrollable segmented row.
- Filters in a full-height bottom sheet with a pinned «Limpiar» and «Ver N vacantes» footer, buttons at least 44 px tall ([Baymard](https://baymard.com/blog/ecommerce-filter-ui)).
- Applied chips in a horizontal scroll row above the list ([Baymard mobile](https://baymard.com/research-articles/mobile-ux-ecommerce)).

## 5. Using the brand purple

**60-30-10 and tint ladders:**
- In product UI the split leans further toward neutrals than the name suggests. Accent goes to "primary buttons, links, highlights, key data" ([zachsimms](https://www.zachsimms.com/design/principles/color-theory/); [scalecomposer](https://scalecomposer.com/learn/color-scales/primary-secondary-accent/)).
- "Most SaaS dashboards run on one brand hue, one status set… and a neutral surface stack… under 20 values total once tints are derived" ([chromabrew](https://www.chromabrew.com/blog/saas-dashboard-color-palette)).

**Suggested ladder:**

| Steps | Use |
|---|---|
| 50 / 100 | Hero wash, the «Siguiente paso» style banner, selected-chip background |
| 200 | Selected border, focus-ring halo |
| 500 / 600 | Primary button, active segment fill, accent icons, links |
| 700 / 800 | Text on tinted backgrounds |

**Dark mode:**
- Don't reuse the light tints. Use a theme-specific container, such as primary at roughly 16–24% alpha over the surface, with a primary-200 foreground ([M3 color roles](https://m3.material.io/styles/color/the-color-system)).
- Check the rendered pairs against WCAG 4.5:1 ([W3C](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum)).

**The user's own reference (S1, Image#17):** the dashboard gets its character from a lavender banner, one dark card with a purple glow, and purple stat accents, while the candidates table stays calm with purple only in its accents. Copy that budget: one tinted hero, purple selection and focus states, purple icons, and neutral cards (S5).

**Shot references** (indexed text only, not viewed):
- [Job Board Filter & Listings](https://dribbble.com/shots/27835742-Job-Board-Filter-Listings): filter sidebar plus job cards.
- [Job Searching Interface – Maqaw](https://dribbble.com/shots/25719315-Job-Searching-Interface-Design-for-Worker-Finder-App): palette includes deep indigo #16168A with lavender #E3E2FD and off-white #FDFCFE. That is a dark accent with a pale tint surface, the ladder idea in practice.
- [Jobsek](https://dribbble.com/shots/15983956-Jobsek-Job-Finder-Website): muted violet #342F51 with a wide search bar hero.
- [Jöb design system (Flowmance)](https://www.flowmance.com/design-systems/job-job-portal): "white and simple… one violet word, a search bar and category chips… soft grey job cards… tinted tags". This is a good restraint model for the list. Avoid its loud slanted violet bands.
- [Worklane](https://designgallery.fourangled.com/design/worklane-modern-job-search-platform-ui-xeukl): a dark-mode job list with sidebar filters, useful for dark-theme reference.
- Mobbin: [Read.cv search with applied filters + "Years of experience" modal](https://mobbin.com/explore/screens/4e20939d-ffd2-452e-8adf-2059b42041fc), [LinkedIn paginated job results](https://mobbin.com/explore/screens/b9369731-90f1-4469-895a-b7e039478aff), [Front search filters](https://mobbin.com/explore/screens/5b596ba2-e13d-4fdd-a1e9-486bda2b3bff).

Use these for principles only (tint surfaces, one accent, neutral cards), not as a look to copy.

## 6. Search area at the top of the page

- **Keep the query visible.** Airbnb keeps "Destination, dates, and guest count… visible above the results" ([TYPENORM](https://typenorm.com/articles/airbnb-ux-teardown)). LinkedIn puts keyword plus location at the top and suggested filters directly under it.
- **Compact hero, about 120–160 px tall on desktop.** One row: keywords (with an icon) + location (state/municipality combobox) + «Buscar», on a 50→white purple wash.
- **Results bar** directly above the list: «128 vacantes» (the `role="status"` element) on the left, «Ordenar: Más recientes ▾» as a small select on the right. A segmented sort uses more space than it deserves.

---

## Recommendations for PeopleFlow

**S1 Brand purple**
1. Add a role-based purple ladder to `design/system.md`. Tokens: `brand-wash` (50) for the hero and banners, `brand-selected-bg/fg` (100/700, with dark-mode counterparts), `brand-ring` (200/500), `brand-accent` (600) for icons and links, `brand-solid` (600) for the primary call to action and the active segment.
2. Give the hero a soft 50→transparent gradient with a faint radial glow (echoing Image#17). Keep cards and the list background neutral (S5) and spend about 10% of the page on accent.
3. Use purple on every interactive selected state and focus ring, always alongside a check icon or weight change.

**S2 Modality**
4. Replace the pills with a single segmented control, Todas / Presencial / Híbrido / Remoto. Make it a `radiogroup` (or `aria-pressed` buttons), the active option filled with `brand-solid` and white text, or tinted with a check icon. It applies instantly through the URL.
5. Remove the separate «Modalidad: …» badge. The control shows its own state, and «Limpiar todo» resets it.

**S3 Filter panel**
6. Direction A, hybrid (recommended to prototype first):
   - Pinned popover chips: Ubicación, Salario, Tipo de contrato, Área, at most 4–5 plus modality.
   - A prominent «Todos los filtros · n» button that opens a right-side drawer on desktop and a full bottom sheet on mobile.
   - The drawer groups the rest into collapsed sections: Ubicación, Condiciones (jornada, contrato, país del postulante), Salario (min/max + moneda/periodo/base), Perfil (idiomas, seniority, años de experiencia, escolaridad).
   - Drawer footer pinned: «Limpiar» and «Ver N vacantes».
7. Direction B, sticky sidebar:
   - 288 px wide, `sticky` with `max-height: calc(100dvh − header)` and its own scroll.
   - Only Modalidad, Ubicación and Salario open by default; other sections collapsed; option lists truncated at 10 with «Ver más».
8. On desktop, every control applies live (salary on Enter, blur or debounce), with a pending dimmed list, scroll preserved and `pagina` reset to 1. Remove «Aplicar filtros» on desktop and keep batch apply only in the mobile sheet.
9. Show an applied-filter row above the list with filters that aren't visible in the bar: «Salario: desde $20k ×», «Inglés ×», and so on, plus «Limpiar todo». Labels must match the panel exactly.
10. Keep one persistent `role="status"` element with «N vacantes»; focus does not move.

**S4 Page length**
11. Direction A removes the tall column entirely. In B, the sticky, capped-height sidebar means the page ends with the pager.
12. On a 390 px phone: sticky compact search bar, «Filtros (n)» button, scrollable modality segment, chips row, cards.

**Open questions for T2 or the code:** whether `/v2/jobs` can return facet counts and a count-only preview; how long real filter navigations take (live filtering needs under ~1 s); and the live layouts of OCC and Computrabajo.

## References

- Baymard: [horizontal toolbars](https://baymard.com/research-articles/horizontal-filtering-sorting-design) · [applied filters](https://baymard.com/research-articles/how-to-design-applied-filters) · [truncation](https://baymard.com/research-articles/truncation-design) · [filter UI](https://baymard.com/blog/ecommerce-filter-ui) · [2024 update](https://baymard.com/research-articles/product-finding-2024-launch) · [mobile](https://baymard.com/research-articles/mobile-ux-ecommerce)
- NN/g: [applying filters](https://www.nngroup.com/articles/applying-filters/) · [filters vs facets](https://www.nngroup.com/articles/filters-vs-facets/) · [mobile tray](https://www.nngroup.com/articles/mobile-faceted-search/)
- Accessibility: [GOV.UK](https://technology.blog.gov.uk/2014/08/14/improving-accessibility-on-gov-uk-search/) · [aria-live counts](https://www.accessible-data-interfaces.com/core-aria-keyboard-navigation-for-data-uis/accessible-filtering-and-faceted-search/announcing-filter-result-counts-with-aria-live/) · [atomica11y filter](https://www.atomica11y.com/accessible-web/filter/) · [WCAG contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum)
- Products: [TYPENORM Airbnb](https://typenorm.com/articles/airbnb-ux-teardown) · [LinkedIn help](https://www.linkedin.com/help/linkedin/answer/a507441/filter-and-sort-job-search-results) · [hidejobs](https://hidejobs.com/learn/linkedin-job-search-filters) · [Indeed help](https://www.indeed.com/help/job-seekers/articles/204488950-improving-your-job-searches-tips-and-help) · [Linear filters](https://linear.app/docs/filters) · [Polaris Filters](https://github.com/Shopify/polaris/blob/main/polaris-react/src/components/Filters/Filters.tsx) · [Wellfound](https://wellfound.com/jobs) · [WWR](https://weworkremotely.com/remote-jobs/search?term=designer)
- Color: [M3 color roles](https://m3.material.io/styles/color/the-color-system) · [M3 chips](https://m3.material.io/components/chips) · [M3 segmented](https://m3.material.io/components/segmented-buttons/overview) · [chromabrew](https://www.chromabrew.com/blog/saas-dashboard-color-palette) · [scalecomposer](https://scalecomposer.com/learn/color-scales/primary-secondary-accent/) · [MDN position](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/position)
- Shots: the Dribbble, Flowmance, Design Gallery and Mobbin links in §5.
