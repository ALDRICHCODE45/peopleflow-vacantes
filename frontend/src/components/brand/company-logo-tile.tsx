"use client";

import { useCallback, useState, type ComponentProps } from "react";
import { cn } from "cn";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { contentRatio, NO_FIT, placeLogo, readLogoFit, readLogoSize, type LogoFit } from "./company-logo-fit";

/**
 * Sizes by place (design/company-logo-settings/02, L11): 14 px radius up to 48 px, a softer 16 px from 64 px.
 * `mini` is the small mock in the settings previews. `square` is the side of the square tile; `auto` keeps that side as the
 * height and as the minimum width, with a padding sized for the height (a percentage would follow the width).
 */
const SIZES = {
  mini: { square: "size-7", auto: "h-7 min-w-7", pad: "p-0.5", shape: "rounded-lg after:rounded-lg text-[10px]" },
  header: { square: "size-10", auto: "h-10 min-w-10", pad: "p-1", shape: "rounded-xl after:rounded-xl text-xs" },
  list: { square: "size-12", auto: "h-12 min-w-12", pad: "p-1", shape: "rounded-xl after:rounded-xl text-sm" },
  card: { square: "size-12", auto: "h-12 min-w-12", pad: "p-1", shape: "rounded-xl after:rounded-xl text-sm" },
  row: { square: "size-16", auto: "h-16 min-w-16", pad: "p-1.5", shape: "rounded-2xl after:rounded-2xl text-lg" },
  detail: { square: "size-16", auto: "h-16 min-w-16", pad: "p-1.5", shape: "rounded-2xl after:rounded-2xl text-lg" },
} as const;
export type CompanyLogoTileSize = keyof typeof SIZES;
/** `square`: avatars (vacancy cards, lists). `auto`: the brand at its natural aspect (careers header, settings). */
export type CompanyLogoTileShape = "square" | "auto";
/** The widest an `auto` tile gets, as width ÷ height: an 800 × 200 wordmark shows at 3:1, contained, never cropped. */
export const COMPANY_LOGO_MAX_RATIO = 3;

/** First letter of the first two words: «Grupo Altavista» → «GA». */
export function companyLogoInitials(name: string): string {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(word => Array.from(word)[0]).join("").toLocaleUpperCase("es-MX");
}

export type CompanyLogoTileProps = {
  name: string;
  /** Absolute logo URL (or a local object URL in previews); null/undefined shows the initials. */
  logoUrl?: string | null;
  size?: CompanyLogoTileSize;
  /** `auto` sizes the tile to the logo once it loads (fixed height, 1:1 up to 3:1); the initials stay square. */
  shape?: CompanyLogoTileShape;
  /** Accessible name of the logo; defaults to «Logo de <name>». */
  alt?: string;
  /** Next to a visible company name: hidden from assistive technology, empty alt. */
  decorative?: boolean;
  /** Overrides the default initials (the public pages keep their own rule). */
  initials?: string;
  className?: string;
  /** Replaces the initials' brand tone (a careers site keeps its own colours). */
  fallbackClassName?: string;
  loading?: ComponentProps<"img">["loading"];
  referrerPolicy?: ComponentProps<"img">["referrerPolicy"];
  /** The size being chosen in the adjust step; otherwise the one saved in the file, or the automatic fit. */
  logoSize?: number;
};

/**
 * The company logo everywhere candidates and the owner see it (L11, vacancy-phone S9): the logo's own background fills the tile and its
 * excess margin goes away; a transparent logo sits on white, also in dark mode, so dark ink stays legible. The logo is never cropped. An
 * image that cannot be read (a photo, another origin) shows whole on a white plate. Until the image loads, and when it is missing or
 * fails, the tile shows the initials on the brand tone.
 */
export function CompanyLogoTile({ name, logoUrl, size = "list", shape = "square", alt, decorative = false, initials, className, fallbackClassName, loading, referrerPolicy, logoSize }: CompanyLogoTileProps) {
  const auto = shape === "auto";
  const { logo, measure, onLoad } = useLoadedLogo(logoUrl);
  const fit = logo && logo.fit.type !== "passthrough" ? logo.fit : null;
  const tileRatio = auto && logo ? clampRatio(fit ? contentRatio(fit.contentBox, logo.ratio) : logo.ratio) : 1;
  const box = SIZES[size];
  return (
    <Avatar data-company-logo-tile="" data-size={size} data-shape={shape} aria-hidden={decorative || undefined}
      style={{ aspectRatio: auto ? String(tileRatio) : undefined, backgroundColor: fit ? fit.type === "solid-bg" ? fit.color : "rgb(255, 255, 255)" : undefined }}
      className={cn("shrink-0 overflow-hidden font-semibold tracking-wide", auto ? `${box.auto} w-auto max-w-full` : box.square, box.shape, className)}>
      {logoUrl && <AvatarImage ref={measure} onLoad={onLoad} src={logoUrl} alt={decorative ? "" : alt ?? `Logo de ${name}`} loading={loading} referrerPolicy={referrerPolicy}
        style={logo && fit ? placeLogo(fit.contentBox, logo.ratio, tileRatio, logoSize ?? readLogoSize(fit.contentBox, logo.width, logo.height)) : undefined}
        className={fit ? "absolute max-w-none rounded-none object-contain" : cn("rounded-[inherit] bg-white object-contain", auto ? box.pad : "p-[8%]")} />}
      <AvatarFallback className={cn("rounded-[inherit] border", fallbackClassName ?? "border-transparent bg-brand-selected text-primary-text", "[font-size:inherit]")}>
        {initials ?? companyLogoInitials(name)}
      </AvatarFallback>
    </Avatar>
  );
}

const clampRatio = (ratio: number) => Math.round(Math.min(COMPANY_LOGO_MAX_RATIO, Math.max(1, ratio)) * 100) / 100;

/**
 * The loaded logo's width ÷ height and how it fits its tile; null until it loads. Base UI mounts the `<img>` only after its own preload,
 * so the image is usually ready on mount and the tile is right from its first paint; `onLoad` covers a browser that decodes it later.
 */
function useLoadedLogo(src: string | null | undefined) {
  const [loaded, setLoaded] = useState<{ src: string; ratio: number; width: number; height: number; fit: LogoFit } | null>(null);
  const read = useCallback((image: HTMLImageElement, complete: boolean) => {
    if (!src || !image.naturalWidth || !image.naturalHeight) return;
    // A half-downloaded image already knows its size, but its pixels would read as blank.
    const fit = complete ? readLogoFit(src, image) : NO_FIT;
    setLoaded(current => current?.src === src && current.fit === fit ? current : { src, ratio: image.naturalWidth / image.naturalHeight, width: image.naturalWidth, height: image.naturalHeight, fit });
  }, [src]);
  const measure = useCallback((image: HTMLImageElement | null) => { if (image) read(image, image.complete); }, [read]);
  const onLoad = useCallback((event: { currentTarget: HTMLImageElement }) => read(event.currentTarget, true), [read]);
  return { logo: loaded && loaded.src === src ? loaded : null, measure, onLoad };
}
