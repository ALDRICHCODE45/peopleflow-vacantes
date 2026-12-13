"use client";

import type { ComponentProps } from "react";
import { cn } from "cn";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

/**
 * Sizes by place (design/company-logo-settings/02, L11): 14 px radius up to 48 px, a softer 16 px from 64 px.
 * `mini` is the small mock in the settings previews.
 */
const SIZES = {
  mini: "size-7 rounded-lg after:rounded-lg text-[10px]",
  header: "size-10 rounded-xl after:rounded-xl text-xs",
  list: "size-12 rounded-xl after:rounded-xl text-sm",
  card: "size-12 rounded-xl after:rounded-xl text-sm",
  row: "size-16 rounded-2xl after:rounded-2xl text-lg",
  detail: "size-16 rounded-2xl after:rounded-2xl text-lg",
} as const;
export type CompanyLogoTileSize = keyof typeof SIZES;

/** First letter of the first two words: «Grupo Altavista» → «GA». */
export function companyLogoInitials(name: string): string {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(word => Array.from(word)[0]).join("").toLocaleUpperCase("es-MX");
}

export type CompanyLogoTileProps = {
  name: string;
  /** Absolute logo URL (or a local object URL in previews); null/undefined shows the initials. */
  logoUrl?: string | null;
  size?: CompanyLogoTileSize;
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
export function CompanyLogoTile({ name, logoUrl, size = "list", alt, decorative = false, initials, className, fallbackClassName, loading, referrerPolicy }: CompanyLogoTileProps) {
  return (
    <Avatar data-company-logo-tile="" data-size={size} aria-hidden={decorative || undefined}
      className={cn("shrink-0 overflow-hidden font-semibold tracking-wide", SIZES[size], className)}>
      {logoUrl && <AvatarImage src={logoUrl} alt={decorative ? "" : alt ?? `Logo de ${name}`} loading={loading} referrerPolicy={referrerPolicy}
        className="rounded-[inherit] bg-white object-contain p-[8%]" />}
      <AvatarFallback className={cn("rounded-[inherit] border border-border bg-background text-foreground [font-size:inherit]", fallbackClassName)}>
        {initials ?? companyLogoInitials(name)}
      </AvatarFallback>
    </Avatar>
  );
}
