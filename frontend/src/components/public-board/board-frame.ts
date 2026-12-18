/**
 * One content width for the marketing site and the public board (odd/tasks/public-board-chrome.md S8, L18): the site's
 * `.container` (marketing/src/styles/tokens.css `--content-width: 1216px`, `--gutter: 32px`, 20 px below 640). The header
 * capsule's outer edges are the content's edges at every breakpoint, so the bar keeps its size and place between the two
 * sites. Keep these values in sync with tokens.css.
 */
export const BOARD_GUTTER = "px-5 sm:px-8";
/** 1216 px of content inside the gutters (1280 px box). */
export const BOARD_CONTAINER = "mx-auto w-full max-w-[1280px] px-5 sm:px-8";
/** The capsule: as wide as the content box (the header carries the gutters). */
export const BOARD_CAPSULE_WIDTH = "mx-auto max-w-[1216px]";
/**
 * The board's content column: the container plus the site's hero rhythm from the bar to the first content
 * (marketing/src/components/PageHero.astro: 88 px, 36 px below 768).
 */
export const BOARD_MAIN = "mx-auto flex w-full max-w-[1280px] min-w-0 flex-1 flex-col gap-6 px-5 pt-9 pb-6 sm:px-8 md:pt-[88px]";
