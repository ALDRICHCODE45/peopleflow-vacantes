import { safeReturnTo } from "@/features/identity/return-to";
import type { SignInAudience } from "./routes";

/** Where an employer lands when no safe return path is given; its guard routes each role. */
export const EMPLOYER_HOME = "/empresa/dashboard";
const EMPLOYER_PAGE = /^\/empresa(\/[A-Za-z0-9_-]+)*\/?$/u;
const LOGIN_PAGE = /^\/empresa\/login\/?$/u;
const INVITATION_RETURN = /^\/empresa\/invitacion\/[A-Za-z0-9_-]+$/u;

/**
 * A same-site employer page to return to (`/empresa/...`: no scheme, host, query, fragment, backslash or dot
 * segment), or `null`. The login page itself is never a return path. Every value read from a URL goes through here
 * before it is rendered or sent anywhere.
 */
export function safeEmployerReturnPath(value: unknown): string | null {
  if (typeof value !== "string" || !EMPLOYER_PAGE.test(value) || LOGIN_PAGE.test(value)) return null;
  return value;
}

/** Where to land after signing in: the safe return path, else the dashboard. */
export function employerReturnPath(value: unknown): string {
  return safeEmployerReturnPath(value) ?? EMPLOYER_HOME;
}

/** A Next.js search parameter used once: a repeated one is ambiguous and ignored. */
export function firstParam(value: string | string[] | undefined): string | null {
  return typeof value === "string" ? value : null;
}

/** True for `/empresa/invitacion/<token>`: the person is signing up to accept an invitation (S6f). */
export function isInvitationReturn(value: string | null | undefined): boolean {
  return typeof value === "string" && INVITATION_RETURN.test(value);
}

/** `path` with `?callbackUrl=` when the callback is a safe return path; otherwise `path` unchanged. */
export function withCallback(path: string, callbackUrl: string | null | undefined): string {
  const safe = safeEmployerReturnPath(callbackUrl);
  return safe ? `${path}?callbackUrl=${encodeURIComponent(safe)}` : path;
}

/** Reads, validates and returns the page's `callbackUrl`, or `undefined`. */
export async function callbackFromSearchParams(searchParams: Promise<Record<string, string | string[] | undefined>> | undefined): Promise<string | undefined> {
  const params = searchParams ? await searchParams : {};
  return safeEmployerReturnPath(firstParam(params.callbackUrl)) ?? undefined;
}

/**
 * Candidate twin of `withCallback` (S5 apply gate): `path?next=` when `next` passes the candidate validator
 * (`safeReturnTo`, features/identity/return-to.ts); otherwise `path` unchanged. Never the employer validator.
 */
export function withCandidateNext(path: string, next: string | null | undefined): string {
  const safe = safeReturnTo(next);
  return safe ? `${path}?next=${encodeURIComponent(safe)}` : path;
}

/**
 * One return path per audience, each with its own validator and parameter: an employer `callbackUrl`
 * (`withCallback`, unchanged) or a candidate `next` (`withCandidateNext`).
 */
export function withReturnPath(audience: SignInAudience, path: string, value: string | null | undefined): string {
  return audience === "employer" ? withCallback(path, value) : withCandidateNext(path, value);
}

/** Reads, validates (candidate validator) and returns the page's `next`, or `undefined`. */
export async function candidateNextFromSearchParams(searchParams: Promise<Record<string, string | string[] | undefined>> | undefined): Promise<string | undefined> {
  const params = searchParams ? await searchParams : {};
  return safeReturnTo(firstParam(params.next)) ?? undefined;
}
