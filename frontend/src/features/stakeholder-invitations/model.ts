import { z } from "zod";
import type { Identity } from "@/features/identity/model";

/**
 * Stakeholder invitations (contract stakeholder-metrics-v1 §1.3): a copyable, single-use link that lasts 7 days.
 * The API stores only a hash of `url_token`, so the link exists once, in the create response.
 */
export const MAX_PENDING_INVITATIONS = 20;
export const INVITATION_PATH = "/empresa/invitacion";
const uuid = z.string().uuid();
const instant = z.string().datetime({ offset: true });
const TOKEN = /^[A-Za-z0-9_-]+$/;
const MAX_TOKEN_LENGTH = 256;

/** Who the link makes the invitee (S6a): a missing or null role is a stakeholder, the only role the previous backend knew. */
export const INVITATION_ROLES = ["stakeholder", "recruiter"] as const;
export type InvitationRole = (typeof INVITATION_ROLES)[number];
export const isInvitationRole = (value: unknown): value is InvitationRole => (INVITATION_ROLES as readonly unknown[]).includes(value);
export const invitationRole = (invitation: { role?: InvitationRole | null }): InvitationRole => invitation.role ?? "stakeholder";
const ROLE_LABELS: Record<InvitationRole, string> = { stakeholder: "Stakeholder", recruiter: "Reclutador" };
export const roleLabel = (role: InvitationRole): string => ROLE_LABELS[role];

/** Optional «Para quién es» label (D11): `string | null` from the new backend, absent from the previous one. */
const note = z.string().nullable().optional();
/** No default: absent stays absent, so today's shapes decode unchanged (S6b); read it through `invitationRole`. */
const role = z.enum(INVITATION_ROLES).nullable().optional();
export const createdInvitationSchema = z.object({ id: uuid, url_token: z.string().min(16).max(MAX_TOKEN_LENGTH).regex(TOKEN), expires_at: instant, created_at: instant, note, role }).strict();
// `created_by` is the owner's user id (backend 280d75bf); the name comes from the members list.
export const pendingInvitationSchema = z.object({ id: uuid, created_at: instant, created_by: uuid, expires_at: instant, note, role }).strict();
export const pendingListSchema = z.object({ items: z.array(pendingInvitationSchema) }).strict();
export const acceptedSchema = z.object({ company_id: uuid, member_id: uuid, role: z.enum(INVITATION_ROLES).optional().default("stakeholder") }).strict();
export const errorEnvelopeSchema = z.object({ error: z.string(), code: z.string() }).passthrough();

export type CreatedInvitation = z.infer<typeof createdInvitationSchema>;
export type PendingInvitation = z.infer<typeof pendingInvitationSchema>;
export type Accepted = z.infer<typeof acceptedSchema>;

type Reference = { status?: number; code?: string };
export type InvitationFailure = {
  ok: false;
  reason: "unauthenticated" | "forbidden" | "limit_reached" | "invalid_note" | "invalid_request" | "server_error" | "no_response" | "unrecognized_response";
  reference: Reference;
};
export type CreateInvitationResult = { ok: true; invitation: CreatedInvitation } | InvitationFailure;
export type ListInvitationsResult = { ok: true; items: PendingInvitation[] } | InvitationFailure;
export type RevokeInvitationResult = { ok: true } | InvitationFailure;
/** One code for unknown, expired, revoked or used-by-someone-else tokens: the page never tells them apart. */
/**
 * Signing up from the link (S6f) adds two: `invalid_name` (the employer account needs a full name first) and
 * `account_not_ready` (the API refused to create the account: email not verified).
 */
export type AcceptFailureReason = "invitation_invalid" | "candidate_account" | "already_company_member" | "unauthenticated" | "server_error" | "no_response" | "unrecognized_response" | "invalid_name" | "account_not_ready";
/** `account` is the employer account the accept created first (S6f), so the page can refresh the identity. */
export type AcceptInvitationResult = { ok: true; companyId: string; memberId: string; role: InvitationRole; account?: Identity } | { ok: false; reason: AcceptFailureReason; reference: Reference };

/** Token-free outcomes the accept page redirects to (`/empresa/invitacion?estado=…`). */
export const ACCEPT_OUTCOMES = ["unido", "invalida", "cuenta-candidato", "ya-miembro", "cuenta-no-lista"] as const;
export type AcceptOutcome = (typeof ACCEPT_OUTCOMES)[number];
export const outcomeFor = (result: AcceptInvitationResult): AcceptOutcome | null => result.ok ? "unido"
  : result.reason === "invitation_invalid" ? "invalida" : result.reason === "candidate_account" ? "cuenta-candidato"
    : result.reason === "already_company_member" ? "ya-miembro" : result.reason === "account_not_ready" ? "cuenta-no-lista"
      // The API answered 401 to a signed-in session: its user does not exist yet, so signing in again would loop.
      // Without a status the action found no session token, which the sign-in card handles.
      : result.reason === "unauthenticated" && result.reference.status === 401 ? "cuenta-no-lista" : null;
export const parseOutcome = (value: string | null | undefined): AcceptOutcome | null =>
  (ACCEPT_OUTCOMES as readonly string[]).includes(value ?? "") ? value as AcceptOutcome : null;

export const NOTE_MAX_LENGTH = 80;
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/u;
export type NoteParse = { ok: true; note: string | undefined } | { ok: false; reason: "too_long" | "control" };
/** Same rule as the API (1..80, no control characters) after trimming; blank means «no note», which is simply not sent. */
export function parseNote(raw: string | undefined): NoteParse {
  const value = (raw ?? "").trim();
  if (value === "") return { ok: true, note: undefined };
  if (CONTROL.test(value)) return { ok: false, reason: "control" };
  if ([...value].length > NOTE_MAX_LENGTH) return { ok: false, reason: "too_long" };
  return { ok: true, note: value };
}

export function invitationUrl(origin: string, token: string): string {
  return `${origin.replace(/\/+$/u, "")}${INVITATION_PATH}/${token}`;
}

export function creatorName(userId: string, members: readonly { user: { id: string; full_name: string } | null }[]): string {
  return members.find(member => member.user?.id === userId)?.user?.full_name || "Ex miembro";
}

const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" });
const calendarDay = (date: Date) => Date.parse(`${dayFormat.format(date)}T00:00:00Z`);
/** Calendar days between today and the expiry, both in America/Mexico_City (contract time zone). */
export function daysUntil(instantValue: string, now: Date = new Date()): number {
  return Math.round((calendarDay(new Date(instantValue)) - calendarDay(now)) / 86_400_000);
}
