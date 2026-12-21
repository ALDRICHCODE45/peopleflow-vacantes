import { getActionAccessToken } from "@/lib/auth/action-session";
import { isSameOriginRequest } from "@/lib/http/same-origin";
import { BodyTooLarge, readBoundedBody } from "@/features/candidate-cvs/bounded-body";
import { createDirectUpload } from "@/features/company-site/api/upload-client";
import { checkDirectUploadRequest, mediaKindSchema, uploadKindSchemaV2 } from "@/features/company-site/media";
import { SECTIONS_V2_ENABLED } from "@/features/company-site/sections-v2";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Same cap as the backend's create body (4 KiB). */
const CAP = 4096;
const error = (status: number, code: string) => Response.json({ error: code, code }, { status, headers: { "cache-control": "no-store" } });
/** Kinds accepted while SECTIONS_V2 is off: the pre-v2 photos plus the company logo (S5). */
const KINDS_WITHOUT_V2: readonly string[] = [...mediaKindSchema.options, "logo"];
/**
 * Direct upload, step 1 (every kind: images and the hero video): the browser declares kind, content
 * type and size and gets a presigned PUT to storage (the file itself never crosses Next/Amplify). The
 * backend body is rebuilt here from the validated fields; the backend still re-checks everything and
 * signs Content-Type and Content-Length. Without sections v2 only the pre-v2 photo kinds and the company
 * logo exist: the logo (Configuración de la empresa, required to publish) never depends on the flag.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    if (!isSameOriginRequest(request)) return error(403, "forbidden");
    const token = await getActionAccessToken();
    if (!token?.trim()) return error(401, "unauthenticated");
    const length = request.headers.get("content-length");
    if (length && (!/^\d+$/.test(length) || !Number.isSafeInteger(Number(length)))) return error(400, "invalid_request");
    if (length && Number(length) > CAP) return error(413, "payload_too_large");
    if (!/^application\/json\s*(;|$)/i.test(request.headers.get("content-type") ?? "")) return error(400, "invalid_request");
    let value: unknown;
    try {
      const bytes = await readBoundedBody(request.body, CAP, AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]));
      value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch (cause) { return cause instanceof BodyTooLarge ? error(413, "payload_too_large") : error(400, "invalid_request"); }
    const checked = checkDirectUploadRequest(value, SECTIONS_V2_ENABLED ? uploadKindSchemaV2.options : KINDS_WITHOUT_V2);
    if (!checked.ok) return error(checked.status, checked.code);
    const result = await createDirectUpload(token, checked.data);
    return result.ok ? Response.json(result.data, { status: 201, headers: { "cache-control": "no-store" } }) : error(result.status, result.code);
  } catch { return error(503, "no_response"); }
}
