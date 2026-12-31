import { getActionAccessToken } from "@/lib/auth/action-session";
import { getPicture } from "@/features/avatars/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const nothing = (status: number) => new Response(null, { status, headers: { "cache-control": "no-store" } });

/** The picture a member made of themselves. The API decides who may see it. Its version travels in the address, so the browser keeps it. */
export async function GET(request: Request, context: { params: Promise<{ user: string }> }): Promise<Response> {
  try {
    const token = await getActionAccessToken();
    if (!token?.trim()) return nothing(401);
    const picture = await getPicture(token, (await context.params).user);
    if (!picture) return nothing(404);
    const asked = new URL(request.url).searchParams.get("v");
    return new Response(picture.bytes, { headers: {
      "content-type": "image/png", "x-content-type-options": "nosniff",
      "cache-control": asked === picture.version ? "private, max-age=31536000, immutable" : "no-store",
    } });
  } catch { return nothing(503); }
}
