/** Loaded/loading geometry; native Card spacing owns all gutters. */
/** S11 (L27): below 768 px the card is compact (16 px spacing, no tile, one facts line); every `max-md:` here is phone-only. */
/**
 * T6 / S6 (odd/tasks/ui-audit-fixes.md, L14): from 768 px the card is design/board-desktop-card/01 «Compacta». The Card is one
 * grid and its header, content and footer step aside (`display: contents`) so their children take named areas:
 *   768–1023  head head / sal sal / tags act   (salary under the facts, like the artboard's 768 frame)
 *   ≥ 1024    head sal  / tags act             (salary column on the right)
 * The breakpoints are rem-based, so with larger text (115 %) a viewport falls back to the narrower layout instead of
 * squeezing. Every class here is `md:`/`lg:` only: the S11 phone card (`max-md:`) is untouched.
 */
const PUBLIC_CARD_GRID = "md:grid md:gap-0 md:px-6 md:py-5 md:grid-cols-[minmax(0,1fr)_auto] md:[grid-template-areas:'head_head'_'sal_sal'_'tags_act'] lg:[grid-template-areas:'head_sal'_'tags_act']";
export const PUBLIC_VACANCY_CARD = `min-w-0 rounded-[18px] [--card-spacing:--spacing(6)] max-md:gap-3 max-md:[--card-spacing:--spacing(4)] [overflow-wrap:anywhere] ${PUBLIC_CARD_GRID}`;
/**
 * No skills (L18/L19, design/board-desktop-card/03 `.vc.nosk`): no empty row. Added after the classes above (tailwind-merge keeps
 * the last value of each property).
 *   768–1023  head head / sal act: salary and buttons share the last row (the salary centred on the 44 px buttons).
 *   ≥ 1024    the header spans three card rows and lends them its title / company / meta rows (subgrid); the salary takes rows
 *             1–2 and the buttons rows 3–4, centred on the meta line. Row 4 (1fr) takes the buttons' overhang and any save
 *             result line, so neither the title, the meta line nor the buttons move when the line appears.
 */
export const PUBLIC_VACANCY_CARD_NO_SKILLS = "md:[grid-template-areas:'head_head'_'sal_act'] lg:[grid-template-areas:'head_sal'_'head_sal'_'head_act'_'._act'] lg:grid-rows-[auto_auto_auto_1fr]";
/**
 * The header's own grid from 768 px: tile (3 rem + the 1 rem gap = a 4 rem track; skills and salary use the same pl-16) | title | «Nueva» | filler, then company and the «place · modality · date» line.
 * The title track is `minmax(0, max-content)`: it grows to its text and no further, so «Nueva» hugs the title, and it
 * shrinks (two-line clamp) before the badge or the salary column do. Company and meta span the flexible filler.
 */
export const PUBLIC_VACANCY_HEADER = "min-w-0 max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-x-3 max-md:has-data-[slot=card-action]:grid-cols-[minmax(0,1fr)_auto] "
  + "md:[grid-area:head] md:gap-0 md:px-0 md:grid-cols-[4rem_minmax(0,max-content)_auto_minmax(0,1fr)] md:has-data-[slot=card-action]:grid-cols-[4rem_minmax(0,max-content)_auto_minmax(0,1fr)] "
  + "md:grid-rows-none md:has-data-[slot=card-description]:grid-rows-none md:[grid-template-areas:'logo_title_badge_.'_'logo_co_co_co'_'._meta_meta_meta']";
/**
 * From 1024 without skills: the header's three rows are the card's rows 1–3 (see PUBLIC_VACANCY_CARD_NO_SKILLS). CardHeader's
 * `@container/card-header` is layout containment, which forces an independent grid (subgrid computes to `none`), so it is dropped
 * here; nothing in the card queries that container.
 */
export const PUBLIC_VACANCY_HEADER_NO_SKILLS = "lg:[container-type:normal] lg:grid-rows-subgrid lg:has-data-[slot=card-description]:grid-rows-subgrid";
export const PUBLIC_VACANCY_TILE = "col-start-1 row-span-2 row-start-1 max-md:hidden md:[grid-area:logo] md:self-start";
export const PUBLIC_VACANCY_TITLE = "col-start-2 row-start-1 min-w-0 max-md:col-start-1 md:[grid-area:title] md:self-baseline";
/** «Nueva»: S11 place on phones (right column); from 768 px right after the title, on its first line's baseline. */
export const PUBLIC_VACANCY_BADGE = "max-md:col-start-2 md:[grid-area:badge] md:self-baseline md:justify-self-start md:ml-2.5";
/**
 * The «Nueva» badge itself from 768 px (L19): violet tint and violet text with a leading dot, so it reads apart from the neutral
 * skill chips (#7B22C9 on the 10 % tint ≈ 6.3:1 light; the dark ramp's violet on its 24 % tint ≈ 5.3:1). Phones keep the S11
 * secondary badge.
 */
export const PUBLIC_VACANCY_NEW_BADGE = "md:gap-1.5 md:bg-brand-selected md:text-primary-text md:before:size-1.5 md:before:shrink-0 md:before:rounded-full md:before:bg-current md:before:content-['']";
/** The initials tile (logos keep their light plate, L11): violet tint, violet initials, no neutral border (L19, 03-A). */
export const PUBLIC_VACANCY_INITIALS = "border-transparent bg-brand-selected text-primary-text";
/** Card title link: violet on hover from 768 px (`--primary-text`, 03-A); phones keep the S11 decorative violet. */
export const PUBLIC_VACANCY_TITLE_LINK = "transition-colors hover:text-(--brand-decorative-strong) md:hover:text-primary-text";
/** Company: one line with «…» from 768 px (full name in the DOM and the tooltip). */
export const PUBLIC_VACANCY_DESCRIPTION = "col-start-2 row-start-2 min-w-0 break-words max-md:col-start-1 md:[grid-area:co] md:truncate";
/** «place · modality» and the date (desktop only; phones keep their S11 line in the content). */
export const PUBLIC_VACANCY_META = "max-md:hidden md:[grid-area:meta] mt-2 flex min-w-0 items-center gap-x-[1.125rem] text-sm text-muted-foreground";
export const PUBLIC_VACANCY_CONTENT = "flex min-w-0 flex-col gap-5 md:contents";
/**
 * Skills: from 768 px, aligned with the title (tile 3 rem + 1 rem gap) and centred on the 44 px buttons' line. One line,
 * always (chips never pile up): one grid row of fit-content(10 rem) tracks. A chip clips its overflow, so its track starts at
 * 0 and all tracks grow equally up to their own width (at most 10 rem): short skills stay whole and long ones share what is
 * left, cut with «…». «+N» does not clip, so its track is never narrower than its text and the rest is always named.
 * Top-aligned in the row, so a save result line under the buttons has the space under the skills to itself.
 */
export const PUBLIC_VACANCY_SKILLS = "max-md:hidden md:[grid-area:tags] md:mt-3.5 md:pl-16 md:self-start md:min-h-11 grid min-w-0 grid-flow-col auto-cols-[fit-content(10rem)] justify-start items-center gap-1.5 overflow-hidden";
/** One chip: clips (see above), text cut with «…» (the full skill stays in the DOM and the tooltip). */
export const PUBLIC_VACANCY_SKILL = "flex min-h-6 min-w-0 overflow-hidden items-center rounded-lg bg-secondary px-2 py-0.5 text-xs leading-4 font-medium text-foreground ring-1 ring-border ring-inset";
export const PUBLIC_VACANCY_RAIL = "min-w-0 rounded-b-[18px] justify-between gap-6 border-t bg-muted/40 -mb-(--card-spacing) pb-(--card-spacing) max-md:gap-3 max-[480px]:flex-col max-[480px]:items-stretch max-[480px]:gap-3 md:contents";
/** Salary: 768–1023 one row under the facts (aligned with the title); from 1024 the right column, right-aligned. */
export const PUBLIC_VACANCY_SALARY = "md:[grid-area:sal] md:mt-2 md:pl-16 lg:mt-0 lg:pl-0 lg:ml-6 lg:text-right";
/**
 * No skills: at 768–1023 the 26 px salary line centres on the 44 px buttons (14 + 22 − 13 = 23 px), top-aligned so a save result
 * line never moves it; from 1024 a 12 px margin keeps 8 px between the salary and the buttons, which start 4 px above the meta
 * row (the meta line drops to meet them when the salary is taller than title + company, as in the artboard).
 */
export const PUBLIC_VACANCY_SALARY_NO_SKILLS = "md:self-start md:mt-[1.4375rem] lg:mt-0 lg:mb-3";
/**
 * An idle status slot (nothing in it, or only an empty persistent `role="status"`) gives its reserved height back, but it is never
 * `display:none`: it, and any live region inside, stay mounted in the accessibility tree so the next message is announced.
 */
export const IDLE_STATUS_SLOT_COLLAPSED = "[&_[data-pf-action-status-slot]:empty]:min-h-0 [&_[data-pf-action-status-slot]:has(>[role=status]:empty)]:min-h-0";
/** Below sm the save control and the CTA share one full row; an idle status slot also drops the row gap instead of vanishing. */
const PUBLIC_VACANCY_CTA_PHONE = "max-sm:[&_[data-pf-action-bar]]:flex-wrap max-sm:[&_[data-pf-action-bar-actions]]:basis-full max-sm:[&_[data-pf-action-bar-actions]]:flex-nowrap max-sm:[&_[data-pf-action-bar-actions]>a]:flex-1 max-sm:[&_[data-pf-action-bar:has([data-pf-action-status-slot]:empty)]]:gap-y-0 "+IDLE_STATUS_SLOT_COLLAPSED;
/** S11 phones: no empty row gap above the actions while the save status is idle (the compact card's footer). */
const PUBLIC_VACANCY_CTA_COMPACT = "max-md:[&_[data-pf-action-bar]:has([data-pf-action-status-slot]:empty)]:gap-y-0";
/**
 * From 768 px a save result line («Vacante guardada · Ver guardadas», «No pudimos cargar tus guardadas · Reintentar») wraps under
 * the actions instead of sitting beside them. Its wrapper's intrinsic width is contained, so it never widens the
 * action/salary column (the title would shrink), and the line itself reaches 12 rem further left, under the one-line skills row, so it
 * reads in one or two lines instead of a narrow stack. An idle line takes no height (IDLE_STATUS_SLOT_COLLAPSED); the toast
 * carries the same message.
 */
const PUBLIC_VACANCY_CTA_DESKTOP = "md:[grid-area:act] md:mt-3.5 md:ml-4 md:self-start md:[&_[data-pf-action-bar]]:flex-wrap md:[&_[data-pf-action-bar]]:justify-end md:[&_[data-pf-action-bar]]:gap-y-0 "
  + "md:[&_[data-pf-action-bar]>div:not([data-pf-action-bar-actions])]:order-last md:[&_[data-pf-action-bar]>div:not([data-pf-action-bar-actions])]:basis-full "
  + "md:[&_[data-pf-action-bar]>div:not([data-pf-action-bar-actions])]:[contain:inline-size] md:[&_[data-pf-action-status-slot]]:justify-end md:[&_[data-pf-action-status-slot]]:-ml-48 md:[&_[role=status]]:justify-end md:[&_[role=status]]:text-right";
/**
 * No skills: from 1024 the buttons start 4 px above the meta row, so the 44 px buttons centre on its 8 + 20 px (8 + 10 − 22). At
 * 768–1023 the salary sits to the left of the buttons, so the save result line stays in the actions column there.
 */
export const PUBLIC_VACANCY_CTA_NO_SKILLS = "lg:-mt-1 md:[&_[data-pf-action-status-slot]]:ml-0 lg:[&_[data-pf-action-status-slot]]:-ml-48";
export const PUBLIC_VACANCY_CTA = `flex min-w-0 flex-col items-end gap-2 max-[480px]:items-stretch ${PUBLIC_VACANCY_CTA_PHONE} ${PUBLIC_VACANCY_CTA_COMPACT} ${PUBLIC_VACANCY_CTA_DESKTOP}`;
/** «Ver vacante»: the S11 solid button on phones, outlined on the card surface from 768 px («Buscar» is the board's only solid fill). */
export const PUBLIC_VACANCY_VIEW_DESKTOP = "md:border-border md:bg-card md:text-foreground md:hover:bg-muted md:hover:text-foreground dark:md:bg-transparent dark:md:hover:bg-input/30";
export const PUBLIC_DETAIL_CARD = "min-w-0 rounded-[18px] [--card-spacing:--spacing(6)] sm:[--card-spacing:--spacing(7)] [overflow-wrap:anywhere]";
export const PUBLIC_DETAIL_HERO = "min-w-0 rounded-[18px] [--card-spacing:--spacing(6)] sm:[--card-spacing:--spacing(8)] [overflow-wrap:anywhere]";
export const PUBLIC_DETAIL_HEADER = "min-w-0 grid-cols-[4rem_minmax(0,1fr)] gap-x-5";
export const PUBLIC_DETAIL_GRID = "grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]";
export const PUBLIC_DETAIL_ASIDE = "row-start-1 min-w-0 lg:col-start-2 lg:sticky lg:top-24 lg:self-start";
export const PUBLIC_DETAIL_FACTS = "grid grid-cols-2 gap-x-5 gap-y-7 sm:grid-cols-3";
export const PUBLIC_DETAIL_BODY = "pf-job-body flex flex-col gap-8 text-[15px] leading-[1.65]";
export const PUBLIC_DETAIL_SECTION = "flex scroll-mt-6 flex-col gap-5";
export const PUBLIC_DETAIL_BENEFITS = "grid gap-x-5 lg:gap-y-5 lg:grid-cols-2";
export const PUBLIC_ACTION_CARD = "min-w-0 rounded-[18px] [--card-spacing:--spacing(6)] [overflow-wrap:anywhere]";
/**
 * The vacancy below `lg` (odd/tasks/vacancy-phone.md S3, design/vacancy-phone/01 «Lectura continua»): the cards dissolve
 * (`display: contents`) and their parts become rows of the article in reading order: company and title, pay, facts, sections.
 * Only for the real page: a preview modal keeps its own layout. Every class is `max-lg:`, so desktop does not change.
 */
export const READING_ARTICLE = "max-lg:gap-5";
export const READING_FLAT = "max-lg:contents";
export const READING_HEADER = "max-lg:grid-cols-[3rem_minmax(0,1fr)] max-lg:gap-x-3 max-lg:gap-y-4 max-lg:rounded-none max-lg:px-0";
export const READING_PAY = "max-lg:order-1 max-lg:static max-lg:flex max-lg:flex-col max-lg:gap-3 [&_[data-public-salary]>span:first-child]:max-lg:text-[1.375rem]";
export const READING_FACTS = "max-lg:order-2 max-lg:flex max-lg:flex-col max-lg:gap-4 max-lg:px-0";
export const READING_BODY = "max-lg:order-3 max-lg:mt-1 max-lg:gap-7";
/** Under the header (56 px on phones, 74 px from `md`); full-bleed, so the text passes behind it. */
export const READING_TABS = "max-lg:sticky max-lg:top-14 md:max-lg:top-[calc(4.5rem+2px)] max-lg:z-20 max-lg:-mx-5 max-lg:rounded-none max-lg:bg-background max-lg:px-5 sm:max-lg:-mx-8 sm:max-lg:px-8";
/** A section that is jumped to stops below the header and the tabs. */
export const READING_ANCHOR = "max-lg:scroll-mt-[calc(5rem+49px)] md:max-lg:scroll-mt-[calc(6rem+51px)]";
