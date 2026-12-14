"use server";

import { z } from "zod";
import { getActionAccessToken } from "@/lib/auth/action-session";
import { createEmployerAccount } from "@/features/identity/employer-account-client";
import { identityFailure } from "@/features/identity/failure";
import { normalizedName, validName, type IdentityFailure } from "@/features/identity/model";
import { acceptInvitation, createInvitation, listInvitations, revokeInvitation, type InvitationClientFailure } from "./client";
import {
  isInvitationRole, parseNote, type AcceptInvitationResult, type InvitationRole, type CreateInvitationResult, type InvitationFailure, type ListInvitationsResult, type RevokeInvitationResult,
} from "./model";

const unauthenticated = { ok: false as const, reason: "unauthenticated" as const, reference: {} };
const noResponse = { ok: false as const, reason: "no_response" as const, reference: {} };
const SAFE_CODES = new Set(["unauthenticated", "forbidden", "invitation_limit_reached", "invitation_invalid", "candidate_account", "already_company_member", "invalid_request", "validation_error", "internal_error"]);

function reference({ error, code }: InvitationClientFailure) {
  const status = "status" in error ? error.status : undefined;
  return { ...(status === undefined ? {} : { status }), ...(code && SAFE_CODES.has(code) ? { code } : {}) };
}
/** Generic transport outcome, shared by the owner screen and the accept page. */
function unavailable(result: InvitationClientFailure): { reason: "unauthenticated" | "server_error" | "no_response" | "unrecognized_response" } {
  const status = "status" in result.error ? result.error.status : undefined;
  if (status === 401) return { reason: "unauthenticated" };
  if (status !== undefined && status >= 500 && status < 600) return { reason: "server_error" };
  if (result.error.kind === "network" || result.error.kind === "timeout") return { reason: "no_response" };
  return { reason: "unrecognized_response" };
}
function ownerFailure(result: InvitationClientFailure): InvitationFailure {
  const status = "status" in result.error ? result.error.status : undefined;
  const reason = status === 400 && result.noteInvalid ? "invalid_note" : status === 403 ? "forbidden" : status === 422 && result.code === "invitation_limit_reached" ? "limit_reached" : unavailable(result).reason;
  return { ok: false, reason, reference: reference(result) };
}

/** Owner only (§1.3); the API answers 403 to anyone else. No role means a stakeholder; an unknown one never reaches the API. */
export async function createStakeholderInvitationAction(input: { note?: string; role?: InvitationRole } = {}): Promise<CreateInvitationResult> {
  try {
    const role = input?.role === undefined ? "stakeholder" : input.role;
    if (!isInvitationRole(role)) return { ok: false, reason: "invalid_request", reference: {} };
    const parsed = parseNote(typeof input?.note === "string" ? input.note : undefined);
    if (!parsed.ok) return { ok: false, reason: "invalid_note", reference: {} };
    const token = await getActionAccessToken();
    if (!token?.trim()) return unauthenticated;
    const result = await createInvitation(token, parsed.note, role);
    return result.ok ? { ok: true, invitation: result.data } : ownerFailure(result);
  } catch { return noResponse; }
}

export async function listStakeholderInvitationsAction(): Promise<ListInvitationsResult> {
  try {
    const token = await getActionAccessToken();
    if (!token?.trim()) return unauthenticated;
    const result = await listInvitations(token);
    return result.ok ? { ok: true, items: result.data } : ownerFailure(result);
  } catch { return noResponse; }
}

export async function revokeStakeholderInvitationAction(id: string): Promise<RevokeInvitationResult> {
  try {
    const token = await getActionAccessToken();
    if (!token?.trim()) return unauthenticated;
    if (!z.string().uuid().safeParse(id).success) return { ok: false, reason: "invalid_request", reference: {} };
    const result = await revokeInvitation(token, id);
    return result.ok ? { ok: true } : ownerFailure(result);
  } catch { return noResponse; }
}

/**
 * Any signed-in user (§1.3). Runs on the server so the token goes to the API in a POST body; it is never logged and
 * never returned. Even a malformed token goes to the API, which checks the account type before the token (§1.3), so a
 * candidate account always learns that it needs an employer account.
 */
export async function acceptStakeholderInvitationAction(invitationToken: string): Promise<AcceptInvitationResult> {
  try {
    const token = await getActionAccessToken();
    if (!token?.trim()) return unauthenticated;
    return await accept(token, invitationToken);
  } catch { return noResponse; }
}

async function accept(token: string, invitationToken: string): Promise<AcceptInvitationResult> {
  const result = await acceptInvitation(token, invitationToken);
  if (result.ok) return { ok: true, companyId: result.data.company_id, memberId: result.data.member_id, role: result.data.role };
  const status = "status" in result.error ? result.error.status : undefined;
  const reason = (status === 404 && result.code === "invitation_invalid") || (status === 400 && result.code === "invalid_request") ? "invitation_invalid"
    : status === 403 && result.code === "candidate_account" ? "candidate_account"
      : status === 409 && result.code === "already_company_member" ? "already_company_member" : unavailable(result).reason;
  return { ok: false, reason, reference: reference(result) };
}

/** How a refused employer account reads on the accept page (S6f); nothing was accepted. */
function accountFailure({ reason, reference: ref }: IdentityFailure): AcceptInvitationResult {
  switch (reason) {
    // A token the API rejects: back to sign-in (a 401 status here would read as «cuenta-no-lista»).
    case "unauthenticated": return unauthenticated;
    case "account_exists": return { ok: false, reason: "candidate_account", reference: ref };
    case "email_not_verified": return { ok: false, reason: "account_not_ready", reference: ref };
    case "validation_error": return { ok: false, reason: "invalid_name", reference: ref };
    case "identity_unavailable":
    case "no_response": return { ok: false, reason: "no_response", reference: ref };
    case "server_error": return { ok: false, reason: "server_error", reference: ref };
    default: return { ok: false, reason: "unrecognized_response", reference: ref };
  }
}

/**
 * S6f: a signed-in person with no account yet (back from signing up through the link) becomes an employer account
 * (`POST /v2/me/employer-account`, only the user row: no company) and then accepts, with the same session. A 200 means
 * the account already was a recruiter (a retry), so the accept goes on. An invalid name never reaches the API.
 */
export async function acceptInvitationAsNewEmployerAction(invitationToken: string, fullName: string): Promise<AcceptInvitationResult> {
  try {
    const name = typeof fullName === "string" ? normalizedName(fullName) : "";
    if (!validName(name)) return { ok: false, reason: "invalid_name", reference: {} };
    const token = (await getActionAccessToken())?.trim();
    if (!token) return unauthenticated;
    const created = await createEmployerAccount({ token, body: { full_name: name } });
    if (!created.ok) return accountFailure(identityFailure(created));
    const result = await accept(token, invitationToken);
    return result.ok ? { ...result, account: created.data } : result;
  } catch { return noResponse; }
}
