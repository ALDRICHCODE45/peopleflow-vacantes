import { z } from "zod";
import type { Readable } from "@/lib/api/unknown-keys";
import { CANDIDATE_SHOWN } from "../model";
import { contactSchema, discardReasonSchema, profileSchema, uuidSchema } from "@/features/pipeline-movement/model";
import { lifecycleSchema } from "@/features/vacancy-lifecycle/model";
import { candidateEditDetailFieldsSchema } from "@/features/org-candidates/edit/edit-model";

const text = z.string().refine(value => !!value.trim());
const timestamp = z.string().datetime({ offset: true });
export const orgCandidateIdentitySchema = z.object({ kind: z.enum(["manual", "organic"]), id: uuidSchema }).strict();
export type OrgCandidateIdentity = z.infer<typeof orgCandidateIdentitySchema>;
const named = z.object({ id: uuidSchema, name: text }).strict();
export const orgCandidateParticipationSchema = z.object({
  id: uuidSchema,
  vacancy: z.object({ id: uuidSchema, title: text, lifecycle: z.object({
    publication: lifecycleSchema.innerType().shape.publication,
    process: lifecycleSchema.innerType().shape.process,
  }).strict() }).strict(),
  stage: named, state: z.enum(["active", "discarded"]), substate: named.nullable(),
  discard: z.object({ reason: discardReasonSchema, comment: z.string().nullable(), discarded_at: timestamp }).strict().nullable(),
  source: z.enum(["manual", "organic"]), applied_at: timestamp, added_by: named.nullable(),
  cv: z.object({ file_name: text, uploaded_at: timestamp, source: z.enum(["candidate", "company"]).optional() }).strict().nullable(),
  original_cv: z.object({ file_name: text, uploaded_at: timestamp }).strict().nullable().optional(),
}).strict().refine(item => (item.state === "discarded") === (item.discard !== null));
export const orgCandidateDetailSchema = orgCandidateIdentitySchema.extend({
  ...candidateEditDetailFieldsSchema.shape,
  full_name: text, professional_title: z.string().nullable(), current_company: z.string().nullable(),
  contact: contactSchema, profile: profileSchema, participations: z.array(orgCandidateParticipationSchema),
  created_by: z.object({ id: uuidSchema, name: z.string().nullable() }).strict().nullable(), created_at: timestamp,
  unreadable: z.array(z.string()).optional(), unreadable_items: z.number().int().positive().optional(),
}).strict();
/** `original` only serves the editor, which waits while anything here is unreadable (S6.5). */
export const DETAIL_READABLE: Readable = {
  shown: { ...CANDIDATE_SHOWN, skills: [], education: null, summary: null, linkedin_url: null, portfolio_url: null, original: null }, list: "participations",
};
export type OrgCandidateDetail = z.infer<typeof orgCandidateDetailSchema>;
export type OrgCandidateParticipation = z.infer<typeof orgCandidateParticipationSchema>;
export type DetailFailure = { ok: false; reason: "not_found" | "unauthenticated" | "forbidden" | "server_error" | "no_response" | "unrecognized_response"; reference: { status?: number; code?: string } };
export type DetailResult = { ok: true; data: OrgCandidateDetail } | DetailFailure;
export function candidateCvHref(candidate: OrgCandidateIdentity, participationId: string, version: "current" | "original" = "current") {
  return `/api/company/candidates/${encodeURIComponent(candidate.kind)}/${encodeURIComponent(candidate.id)}/participations/${encodeURIComponent(participationId)}/cv${version === "original" ? "/original" : ""}`;
}
