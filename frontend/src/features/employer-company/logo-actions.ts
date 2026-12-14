"use server";

import { z } from "zod";
import { getActionAccessToken } from "@/lib/auth/action-session";
import { getSite } from "@/features/company-site/api/client";
import { removeCompanyLogo, setCompanyLogo, type CompanyLogo } from "./api/logo-client";
import { reference, status, unavailable } from "./company-write";
import type { CompanyUnavailable, Reference } from "./actions";

const mediaIdSchema = z.string().uuid();

export type SetCompanyLogoState =
  | { kind: "updated"; logo: CompanyLogo }
  | { kind: "invalid_media" | "invalid" | "unauthenticated" | "forbidden"; reference: Reference }
  | CompanyUnavailable;
export type RemoveCompanyLogoState =
  | { kind: "removed" }
  | { kind: "unauthenticated" | "forbidden"; reference: Reference }
  | CompanyUnavailable;

/** Owner only: makes an uploaded `kind:"logo"` media the company logo. Only safe reasons cross back, never backend text. */
export async function setCompanyLogoAction(mediaId: string): Promise<SetCompanyLogoState> {
  try {
    const token = await getActionAccessToken();
    if (!token?.trim()) return { kind: "unauthenticated", reference: {} };
    const id = mediaIdSchema.safeParse(mediaId);
    if (!id.success) return { kind: "invalid_media", reference: {} };
    const result = await setCompanyLogo({ token, mediaId: id.data });
    if (result.ok) return { kind: "updated", logo: result.data };
    const ref = reference(result);
    const code = result.envelope?.code;
    switch (status(result)) {
      case 400:
        // Media of another company or not a logo.
        if (code === "validation_error" && result.envelope?.fields?.some(item => item.field === "media_id")) return { kind: "invalid_media", reference: ref };
        if (code === "invalid_request") return { kind: "invalid", reference: ref };
        break;
      case 401: return { kind: "unauthenticated", reference: ref };
      case 403: return { kind: "forbidden", reference: ref };
    }
    return unavailable(result);
  } catch { return unavailable(); }
}

/** Owner only, idempotent: the company has no logo afterwards. */
export async function removeCompanyLogoAction(): Promise<RemoveCompanyLogoState> {
  try {
    const token = await getActionAccessToken();
    if (!token?.trim()) return { kind: "unauthenticated", reference: {} };
    const result = await removeCompanyLogo({ token });
    if (result.ok) return { kind: "removed" };
    const ref = reference(result);
    if (status(result) === 401) return { kind: "unauthenticated", reference: ref };
    if (status(result) === 403) return { kind: "forbidden", reference: ref };
    return unavailable(result);
  } catch { return unavailable(); }
}

/**
 * Whether the careers site is published, for the «Quitar logo» confirmation (removing keeps a published site online but blocks
 * publishing again). Only the boolean crosses back; `null` when it could not be read (the copy then covers both cases).
 */
export async function loadSitePublishedAction(): Promise<boolean | null> {
  try {
    const token = await getActionAccessToken();
    if (!token?.trim()) return null;
    const result = await getSite(token);
    return result.kind === "success" ? result.data.published !== null : null;
  } catch { return null; }
}
