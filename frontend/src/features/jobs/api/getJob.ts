import { queryOptions } from "@tanstack/react-query";

import { requestJson } from "../../../lib/api/server";
import type { RequestJsonResult } from "../../../lib/api/server";
import { isValidJobId } from "../jobId";
import { findSampleJob } from "../sample-jobs";
import { publicJobDetailSchema } from "../schemas";
import type { PublicJobDetail } from "../types";

import { vacancyUnavailableEnvelopeSchema, type VacancyUnavailableEnvelope } from "./vacancy-availability";

const NOT_FOUND_STATUS = 404;

/**
 * Feature-owned TanStack Query options for the job detail read.
 *
 * The array query key is JSON-serializable and contains the exact `jobId`, so
 * a fresh request-scoped server `QueryClient` dedupes identical detail reads
 * within one render. The `queryFn` is the only application-facing caller of
 * the server-only transport; no retry semantics are configured here.
 */
export function getJobQueryOptions(jobId: string) {
 return queryOptions({
  queryKey: ["jobs", "detail", jobId],
  queryFn: () => getJob(jobId),
 });
}

/**
 * Server-only query function for the job detail read.
 *
 * Malformed identifiers are rejected locally before any URL, environment, or
 * transport access, so a malformed detail UUID can never reach the backend.
 */
export async function getJob(
 jobId: string,
): Promise<RequestJsonResult<PublicJobDetail, VacancyUnavailableEnvelope>> {
 if (!isValidJobId(jobId)) {
  return {
   ok: false,
   error: { kind: "not_found", retryable: false, status: NOT_FOUND_STATUS },
  };
 }

 // Loaded lazily so the malformed short-circuit above never triggers the
 // eager environment validation or the server-only import resolution.
 const { serverEnv } = await import("../../../lib/env/server");

 // Sample mode answers before any URL or transport work: a known sample id
 // returns its vacancy and an unknown one keeps the canonical not-found shape,
 // both without touching the network. When disabled the API path below is
 // unchanged.
 if (serverEnv.sampleJobs) {
  const sample = findSampleJob(jobId);
  if (sample === undefined) {
   return {
    ok: false,
    error: { kind: "not_found", retryable: false, status: NOT_FOUND_STATUS },
   };
  }
  return { ok: true, data: sample };
 }

 const url = new URL(`/v2/jobs/${jobId}`, serverEnv.apiBaseUrl);

 return requestJson(url.toString(), {
  unknownKeys: "ignore",
  decoder: (value: unknown) => publicJobDetailSchema.parse(value),
  errorDecoder: (value: unknown) => {
   const envelope = vacancyUnavailableEnvelopeSchema.parse(value);
   if (envelope.data.id.toLowerCase() !== jobId.toLowerCase()) throw new Error("Unexpected vacancy");
   return envelope;
  },
  notFoundStatus: NOT_FOUND_STATUS,
  timeoutMs: serverEnv.apiTimeoutMs,
 });
}
