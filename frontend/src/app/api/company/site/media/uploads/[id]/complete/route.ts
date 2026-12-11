import { getActionAccessToken } from "@/lib/auth/action-session";
import { isSameOriginRequest } from "@/lib/http/same-origin";
import { completeHeroVideoUpload } from "@/features/company-site/api/upload-client";
import { UPLOAD_ID_PATTERN } from "@/features/company-site/media";
import { SECTIONS_V2_ENABLED } from "@/features/company-site/sections-v2";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const error = (status: number, code: string) => Response.json({ error: code, code }, { status, headers: { "cache-control": "no-store" } });
/**
 * Hero video direct upload, step 3 (after the browser's PUT to storage): the backend verifies the
 * stored object and creates the media. 201 = new media, 200 = replay of the same media; a malformed
 * id is answered like the backend's unknown id (404), without calling it. No body is forwarded.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    if (!isSameOriginRequest(request)) return error(403, "forbidden");
    const token = await getActionAccessToken();
    if (!token?.trim()) return error(401, "unauthenticated");
    if (!SECTIONS_V2_ENABLED) return error(400, "invalid_request");
    const { id } = await context.params;
    if (typeof id !== "string" || !UPLOAD_ID_PATTERN.test(id)) return error(404, "not_found");
    const result = await completeHeroVideoUpload(token, id);
    return result.ok ? Response.json(result.data, { status: result.status, headers: { "cache-control": "no-store" } }) : error(result.status, result.code);
  } catch { return error(503, "no_response"); }
}
