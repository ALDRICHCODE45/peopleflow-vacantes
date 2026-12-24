/** The logo inside its image, as fractions of the margin to leave out on each side. */
export type ContentBox = { top: number; right: number; bottom: number; left: number };

export type LogoFit =
  /** The logo brings its own even background: it becomes the plate. */
  | { type: "solid-bg"; color: string; contentBox: ContentBox }
  | { type: "transparent-bg"; contentBox: ContentBox }
  /** A photo, a blank image or pixels the browser may not read: show the image whole, as it is. */
  | { type: "passthrough" };

export const NO_FIT: LogoFit = { type: "passthrough" };
/** Longest side of the copy that is read: enough to place the logo within 1 %. */
const ANALYSIS_SIDE = 128;
const OPAQUE = 240;
const TRANSPARENT = 15;
/** Share of the border that must agree; the rest may be a logo that touches an edge. */
const EVEN_BORDER = 0.9;
/** How far a border pixel may be from the background, per channel: absorbs JPEG noise, rejects gradients. */
const BORDER_TOLERANCE = 30;
/** Stricter for the content, so light grey lettering on white still counts as logo. Too much content is safe: it only zooms less. */
const CONTENT_TOLERANCE = 12;
/** Anything smaller than this share of the image is a speck, not a logo. */
const MIN_CONTENT = 0.04;

/** Finds the logo's background and where the logo is, from RGBA pixels. */
export function analyzeLogoPixels(pixels: Uint8ClampedArray, width: number, height: number): LogoFit {
  if (width < 3 || height < 3 || pixels.length < width * height * 4) return NO_FIT;
  const border: number[] = [];
  for (let x = 0; x < width; x++) border.push(x * 4, ((height - 1) * width + x) * 4);
  for (let y = 1; y < height - 1; y++) border.push(y * width * 4, (y * width + width - 1) * 4);
  const agree = (matches: (i: number) => boolean) => border.filter(matches).length >= border.length * EVEN_BORDER;

  if (agree(i => pixels[i + 3] <= TRANSPARENT)) {
    const contentBox = findContent(width, height, i => pixels[i + 3] > TRANSPARENT);
    return contentBox ? { type: "transparent-bg", contentBox } : NO_FIT;
  }

  // The median is the background's exact colour even when the logo touches an edge; an average would leave a visible seam.
  const opaque = border.filter(i => pixels[i + 3] >= OPAQUE);
  if (opaque.length < border.length * EVEN_BORDER) return NO_FIT;
  const background = [0, 1, 2].map(channel => opaque.map(i => pixels[i + channel]).sort((a, b) => a - b)[opaque.length >> 1]);
  const isBackground = (i: number, tolerance: number) =>
    pixels[i + 3] >= OPAQUE && background.every((value, channel) => Math.abs(pixels[i + channel] - value) <= tolerance);
  if (!agree(i => isBackground(i, BORDER_TOLERANCE))) return NO_FIT;
  const contentBox = findContent(width, height, i => !isBackground(i, CONTENT_TOLERANCE));
  return contentBox ? { type: "solid-bg", color: `rgb(${background.join(", ")})`, contentBox } : NO_FIT;
}

function findContent(width: number, height: number, isContent: (i: number) => boolean): ContentBox | null {
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isContent((y * width + x) * 4)) continue;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  if (Math.max((right - left + 1) / width, (bottom - top + 1) / height) < MIN_CONTENT) return null;
  return { top: top / height, right: (width - 1 - right) / width, bottom: (height - 1 - bottom) / height, left: left / width };
}

const analysed = new Map<string, LogoFit>();

/**
 * Reads an image that is already loaded, once per URL and without asking for it again. Reading needs a same-origin image (the app
 * serves `/media/sitios/<id>` itself); any other logo keeps showing whole.
 */
export function readLogoFit(src: string, image: HTMLImageElement): LogoFit {
  const known = analysed.get(src);
  if (known) return known;
  let fit = NO_FIT;
  try {
    const scale = Math.min(1, ANALYSIS_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(3, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(3, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (context) {
      context.imageSmoothingQuality = "high";
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      fit = analyzeLogoPixels(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
    }
  } catch {
    // Another origin: the browser refuses to hand over the pixels.
  }
  analysed.set(src, fit);
  return fit;
}

/** The content's own width ÷ height, for an image of that natural ratio. */
export function contentRatio(box: ContentBox, imageRatio: number): number {
  return imageRatio * (1 - box.left - box.right) / (1 - box.top - box.bottom);
}

/** Free space around the logo, as a share of the tile's height (artboard design/vacancy-phone/05). */
const MARGIN = 0.125;
/** The image whole takes at least this share of the tile, as it does without a fit (8 % padding). */
const WHOLE_IMAGE = 0.84;

/** What the logo's longest side takes of a square tile at size 1. */
export const LOGO_SHARE = 1 - 2 * MARGIN;
/** With a chosen size the logo still keeps this much free on each side, so it is never cropped. */
const EDGE = 0.03;

/**
 * Longest side of the files the adjust step saves, a signature nobody produces by chance: their margin is the size the company chose, not
 * excess to trim. Without it (a future re-encode) the logo falls back to the automatic size.
 */
export const ADJUSTED_SIDE = 1021;
/** Sizes the adjust step offers, over the automatic fit (1). */
export const LOGO_SIZE = { min: 0.5, max: 1.2, step: 0.01 } as const;

/** The size chosen in the adjust step, or undefined for any other file. */
export function readLogoSize(box: ContentBox, width: number, height: number): number | undefined {
  if (Math.max(width, height) !== ADJUSTED_SIDE) return undefined;
  return Math.max(width * (1 - box.left - box.right), height * (1 - box.top - box.bottom)) / ADJUSTED_SIDE / LOGO_SHARE;
}

/** The size a logo gets by itself in a square tile: above 1 when showing the whole image is larger than the fit. */
export function autoLogoSize(box: ContentBox, imageRatio: number): number {
  const content = Math.max(imageRatio * (1 - box.left - box.right), 1 - box.top - box.bottom);
  return Math.max(1, WHOLE_IMAGE * Math.min(1 / imageRatio, 1) * content / LOGO_SHARE);
}

/**
 * Size and position of the image, in percent of a tile of that width ÷ height, so the logo sits centred and whole in it: as large as the
 * margin allows, and never smaller than showing the whole image. Plain CSS: `object-view-box` is missing in Firefox and older iPhones.
 * A chosen `size` multiplies the fit instead, up to the tile's edge.
 */
export function placeLogo(box: ContentBox, imageRatio: number, tileRatio: number, size?: number) {
  const contentWidth = imageRatio * (1 - box.left - box.right), contentHeight = 1 - box.top - box.bottom;
  // In units of the tile's height; the image is `imageRatio` wide and 1 high before scaling.
  const within = (margin: number) => Math.min((tileRatio - 2 * margin) / contentWidth, (1 - 2 * margin) / contentHeight);
  const scale = size === undefined
    ? Math.max(within(MARGIN), WHOLE_IMAGE * Math.min(tileRatio / imageRatio, 1))
    : Math.min(within(MARGIN) * size, within(EDGE));
  const percent = (value: number) => `${Math.round(value * 1e4) / 100}%`;
  return {
    width: percent(imageRatio * scale / tileRatio),
    height: percent(scale),
    left: percent(0.5 - (1 + box.left - box.right) / 2 * imageRatio * scale / tileRatio),
    top: percent(0.5 - (1 + box.top - box.bottom) / 2 * scale),
  };
}
