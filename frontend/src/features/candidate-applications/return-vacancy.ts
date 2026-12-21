import { getJob } from "@/features/jobs/api/getJob";
import { applicationReturnJobId } from "@/features/identity/return-to";

/**
 * Server-only: the title of the vacancy a candidate `next` returns to (S5 verify eyebrow «Último paso para postularte
 * a {puesto}»), or `null` when `next` is not a `/vacantes/<id>/postular` path or the read fails. A vacancy that closed
 * meanwhile still has a title (410 envelope). Never throws: the eyebrow falls back to its generic copy.
 */
export async function applicationReturnTitle(next: string | null | undefined): Promise<string | null> {
  const jobId = applicationReturnJobId(next);
  if (!jobId) return null;
  try {
    const result = await getJob(jobId);
    if (result.ok) return result.data.title;
    return result.envelope?.data.title ?? null;
  } catch {
    return null;
  }
}
