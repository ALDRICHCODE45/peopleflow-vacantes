"use client";

import { useCallback, useState, type ComponentProps } from "react";
import { cn } from "cn";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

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
  fallbackClassName?: string;
  loading?: ComponentProps<"img">["loading"];
  referrerPolicy?: ComponentProps<"img">["referrerPolicy"];
};

/**
 * The company logo everywhere candidates and the owner see it (L11): a square tile, the logo shown whole (`object-contain`, never
 * cropped) on a light plate that stays light in dark mode, so a transparent logo with dark ink stays legible. Until the image loads,
 * and when it is missing or fails, the tile shows the initials on the theme's background.
 */
export function CompanyLogoTile({ name, logoUrl, size = "list", shape = "square", alt, decorative = false, initials, className, fallbackClassName, loading, referrerPolicy }: CompanyLogoTileProps) {
  const auto = shape === "auto";
  const ratio = useNaturalRatio(auto ? logoUrl : null);
  const box = SIZES[size];
  return (
    <Avatar data-company-logo-tile="" data-size={size} data-shape={shape} aria-hidden={decorative || undefined}
      style={auto ? { aspectRatio: String(ratio.value) } : undefined}
      className={cn("shrink-0 overflow-hidden font-semibold tracking-wide", auto ? `${box.auto} w-auto max-w-full` : box.square, box.shape, className)}>
      {logoUrl && <AvatarImage ref={auto ? ratio.measure : undefined} onLoad={auto ? ratio.onLoad : undefined} src={logoUrl} alt={decorative ? "" : alt ?? `Logo de ${name}`} loading={loading} referrerPolicy={referrerPolicy}
        className={cn("rounded-[inherit] bg-white object-contain", auto ? box.pad : "p-[8%]")} />}
      <AvatarFallback className={cn("rounded-[inherit] border border-border bg-background text-foreground [font-size:inherit]", fallbackClassName)}>
        {initials ?? companyLogoInitials(name)}
      </AvatarFallback>
    </Avatar>
  );
}

/**
 * The loaded logo's width ÷ height, clamped to 1…3 (1 until it loads, and when it fails). Base UI mounts the `<img>` only after
 * its own preload, so the natural size is usually there on mount; `onLoad` covers a browser that decodes it later.
 */
function useNaturalRatio(src: string | null | undefined) {
  const [measured, setMeasured] = useState<{ src: string; ratio: number } | null>(null);
  const read = useCallback((image: HTMLImageElement | null) => {
    if (!image || !src || !image.naturalWidth || !image.naturalHeight) return;
    const ratio = Math.round(Math.min(COMPANY_LOGO_MAX_RATIO, Math.max(1, image.naturalWidth / image.naturalHeight)) * 100) / 100;
    setMeasured(current => current?.src === src && current.ratio === ratio ? current : { src, ratio });
  }, [src]);
  const onLoad = useCallback((event: { currentTarget: HTMLImageElement }) => read(event.currentTarget), [read]);
  return { value: measured && measured.src === src ? measured.ratio : 1, measure: read, onLoad };
}
