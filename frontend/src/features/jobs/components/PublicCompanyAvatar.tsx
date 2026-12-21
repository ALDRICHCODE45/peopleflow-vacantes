"use client";

import { CompanyLogoTile } from "@/components/brand/company-logo-tile";
import type { PublicJobItem } from "../types";
import { companyInitials } from "./prototype-ui";

/**
 * The same quiet company tile for logos, missing images and failed image loads: the shared square logo tile (whole logo on a light
 * plate, L11). Decorative: the company name is always visible next to it. `initialsClassName` restyles the initials only (the board
 * card's violet tint, L19).
 */
export function PublicCompanyAvatar({ company, detail = false, initialsClassName = "pf-public-accent text-primary" }: { company: PublicJobItem["company"]; detail?: boolean; initialsClassName?: string }) {
  return <CompanyLogoTile name={company.name} logoUrl={company.logo_url} size={detail ? "detail" : "list"} decorative initials={companyInitials(company.name)}
    loading="lazy" referrerPolicy="no-referrer" fallbackClassName={initialsClassName} />;
}
