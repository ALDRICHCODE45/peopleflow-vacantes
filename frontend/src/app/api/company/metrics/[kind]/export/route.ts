import type { MetricsClientFailure } from "@/features/company-metrics/client";
import { detailApiQuery, isListKind, parseDetail } from "@/features/company-metrics/detail/query";
import { exportDetail, PEOPLE_EXPORT } from "@/features/company-metrics/export-client";
import { mexicoToday } from "@/features/company-metrics/period";
import { parsePeople, peopleQuery } from "@/features/company-metrics/process/query";
import { getActionAccessToken } from "@/lib/auth/action-session";
import { isSameOriginRequest } from "@/lib/http/same-origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const HEADERS = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
const rows = new Intl.NumberFormat("es-MX");

/** Errors are JSON with a code, never the backend's text; `extra` carries only fields the contract defines. */
const problem = (status: number, code: string, extra: Record<string, unknown> = {}) => Response.json({ error: code, code, ...extra }, { status, headers: HEADERS });

function failure({ error, envelope }: MetricsClientFailure): Response {
  const status = error.status;
  if (error.kind === "missing_token" || status === 401) return problem(401, "unauthenticated");
  if (error.kind === "invalid_request") return problem(404, "not_found");
  if (status === 403) return problem(403, "forbidden");
  if (status === 422 && envelope?.code === "metrics_export_too_large") {
    const limit = envelope.limit ?? 50_000;
    return problem(422, "metrics_export_too_large", {
      message: `Son más de ${rows.format(limit)} filas: acota el periodo o los filtros`,
      ...(envelope.row_count !== undefined && envelope.limit !== undefined ? { row_count: envelope.row_count, limit: envelope.limit } : {}),
    });
  }
  if (status === 422 && envelope?.code === "invalid_filter") return problem(422, "invalid_filter", envelope.fields ? { fields: envelope.fields } : {});
  if (status !== undefined && status >= 500 && status < 600) return problem(502, "server_error");
  if (error.kind === "network" || error.kind === "timeout") return problem(503, "no_response");
  return problem(502, "unrecognized_response");
}

/** The list the path names with its validated query, or null. The people of a column (process-report-v1 §3) have their own. */
function asked(kind: string, search: URLSearchParams) {
  if (kind === PEOPLE_EXPORT) {
    const state = parsePeople(search);
    return state && { kind: PEOPLE_EXPORT, query: peopleQuery(state, mexicoToday()) } as const;
  }
  if (!isListKind(kind)) return null;
  // The path decides the kind; a `kind` in the query never overrides it.
  search.set("kind", kind);
  const state = parseDetail(search);
  return state && isListKind(state.kind) ? { kind: state.kind, query: detailApiQuery(state, mexicoToday()) } : null;
}

/**
 * «Exportar CSV» of the metrics detail page (contract v2 §8): the same validated query as the list, without cursor or
 * limit, streamed from the API with the session token. The API decides every error before the first byte (placements
 * and candidates record their audit row first), so a 200 here is the CSV itself; the browser downloads it only then.
 * POST like the audit export, even though the API export is a GET: SameSite=Lax then keeps the session cookie off any
 * cross-site navigation or subresource, and the Origin/Sec-Fetch-Site check is a second layer, not the only one.
 */
export async function POST(request: Request, context: { params: Promise<{ kind: string }> }): Promise<Response> {
  try {
    if (!isSameOriginRequest(request)) return problem(403, "forbidden");
    const { kind } = await context.params;
    const list = asked(kind, new URLSearchParams(new URL(request.url).searchParams));
    if (!list) return problem(404, "not_found");
    const token = await getActionAccessToken();
    if (!token?.trim()) return problem(401, "unauthenticated");
    const result = await exportDetail(token, list.kind, list.query);
    if (!result.ok) return failure(result);
    return new Response(result.data.body, { status: 200, headers: { ...HEADERS, "content-type": result.data.contentType, "content-disposition": result.data.disposition } });
  } catch { return problem(503, "no_response"); }
}
