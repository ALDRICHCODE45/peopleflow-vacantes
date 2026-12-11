import { getActionAccessToken } from "@/lib/auth/action-session";
import { isSameOriginRequest } from "@/lib/http/same-origin";
import { BodyTooLarge, readBoundedBody } from "@/features/candidate-cvs/bounded-body";
import { createHeroVideoUpload } from "@/features/company-site/api/upload-client";
import { HERO_VIDEO_MAX_BYTES, HERO_VIDEO_TYPE, heroVideoUploadRequestSchema } from "@/features/company-site/media";
import { SECTIONS_V2_ENABLED } from "@/features/company-site/sections-v2";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Same cap as the backend's create body (4 KiB). */
const CAP = 4096;
const error = (status: number, code: string) => Response.json({ error: code, code }, { status, headers: { "cache-control": "no-store" } });
/**
 * Hero video direct upload, step 1: the browser declares the MP4 size and gets a presigned PUT to
 * storage (the video itself never crosses Next/Amplify). The backend body is rebuilt here from the
 * validated fields; the backend still re-checks everything and signs Content-Type and Content-Length.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    if (!isSameOriginRequest(request)) return error(403, "forbidden");
    const token = await getActionAccessToken();
    if (!token?.trim()) return error(401, "unauthenticated");
    if (!SECTIONS_V2_ENABLED) return error(400, "invalid_request");
    const length = request.headers.get("content-length");
    if (length && (!/^\d+$/.test(length) || !Number.isSafeInteger(Number(length)))) return error(400, "invalid_request");
    if (length && Number(length) > CAP) return error(413, "payload_too_large");
    if (!/^application\/json\s*(;|$)/i.test(request.headers.get("content-type") ?? "")) return error(400, "invalid_request");
    let value: unknown;
    try {
      const bytes = await readBoundedBody(request.body, CAP, AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]));
      value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch (cause) { return cause instanceof BodyTooLarge ? error(413, "payload_too_large") : error(400, "invalid_request"); }
    const parsed = heroVideoUploadRequestSchema.safeParse(value);
    if (!parsed.success) return error(400, "invalid_request");
    if (parsed.data.content_type !== HERO_VIDEO_TYPE) return error(415, "unsupported_media_type");
    if (parsed.data.size > HERO_VIDEO_MAX_BYTES) return error(413, "payload_too_large");
    const result = await createHeroVideoUpload(token, parsed.data.size);
    return result.ok ? Response.json(result.data, { status: 201, headers: { "cache-control": "no-store" } }) : error(result.status, result.code);
  } catch { return error(503, "no_response"); }
}
