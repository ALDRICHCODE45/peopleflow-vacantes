import * as React from "react";
import { SavedJobReturnIntent } from "@/features/saved-vacancies/return-intent";
import { QueryClient } from "@tanstack/react-query";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { listJobsQueryOptions } from "../../../../features/jobs/api/listJobs";
import { JobsNavigationIsland } from "../../../../features/jobs/components/JobsNavigationIsland";
import { JobsResults, type JobsResultsNotice } from "../../../../features/jobs/components/JobsResults";
import { isInvalidJobsPage, jobsFirstPageQuery, jobsPastEndUrl } from "../../../../features/jobs/pagination";
import {
  buildJobsUrl,
  isCanonicalJobsQuery,
  parseJobsQuery,
} from "../../../../features/jobs/url";
import type { JobsQuery } from "../../../../features/jobs/url";

// The list read is request-scoped: it runs on the Node server per request with live search params and is never cached by
// Next itself. The response is shared at the CDN for 60 s per query string (next.config.ts, odd/tasks/public-board-chrome.md
// S7), so nothing here may read the viewer: no cookie, header or session.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The root template adds «| PeopleFlow»: the tab reads «Vacantes de empleo | PeopleFlow». */
export const metadata: Metadata = {
  title: "Vacantes de empleo",
  description: "Explora vacantes publicadas y filtra por ubicación, modalidad, jornada, tipo de contrato y área profesional.",
};

/** Flattens Next's scalar-or-repeated search params into raw query text. */
function rawSearchText(
  searchParams: Record<string, string | string[] | undefined>,
): string {
  const raw = new URLSearchParams();
  // Empty and repeated values are preserved verbatim so the canonical
  // comparison sees them and redirects before any query client exists.
  for (const [key, value] of Object.entries(searchParams)) {
    if (typeof value === "string") {
      raw.append(key, value);
    } else if (Array.isArray(value)) {
      for (const entry of value) {
        raw.append(key, entry);
      }
    }
  }
  return raw.toString();
}

export default async function VacantesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { guardar, ...filters } = await searchParams;
  const rawQuery = rawSearchText(filters);
  const withIntent = (url: string) => {
    const intent = rawSearchText({ guardar });
    return `${url}${intent ? `${url.includes("?") ? "&" : "?"}${intent}` : ""}`;
  };

  // Canonical redirect before any API access: non-canonical input (unknown
  // keys, invalid enums, repeated values, unsanitized text, a page beyond
  // ceil(1000 / por_pagina), old cursor links) is redirected to its canonical
  // URL and `redirect` throws before the query client exists.
  if (!isCanonicalJobsQuery(rawQuery)) {
    redirect(withIntent(buildJobsUrl(parseJobsQuery(rawQuery))));
  }

  let query: JobsQuery = parseJobsQuery(rawQuery);

  // Fresh request-scoped server client: one `fetchQuery` per render, no
  // provider, no hydration/dehydration, and no client cache crosses requests.
  const queryClient = new QueryClient();
  let result = await queryClient.fetchQuery(listJobsQueryOptions(query));
  let notice: JobsResultsNotice | undefined;
  // A page link the backend rejects (a 400 that is not invalid_filter on a
  // read with page or limit) answers page 1 of the same search with a short
  // notice instead of an error.
  if (isInvalidJobsPage(result, query)) {
    query = jobsFirstPageQuery(query);
    result = await queryClient.fetchQuery(listJobsQueryOptions(query));
    notice = "invalid-page";
  }
  // A failed read (5xx, timeout, network, unrecognized payload) never answers 200: this response is shared at the CDN for
  // 60 s (S7), and a 200 error card would replace the good copy. The route error boundary (../error.tsx) shows the retry
  // and Next answers 500, so the CDN keeps serving the last good list. Only the backend's documented 400 envelope (a bad
  // filter or page in this very URL) renders its own card in the results.
  if (!result.ok && !(result.error.kind === "status" && result.error.status === 400 && result.envelope)) {
    throw new Error("Las vacantes no pudieron cargarse");
  }
  // A page past the end (the list shrank, or a hand-edited link) goes to the last real page.
  const pastEnd = jobsPastEndUrl(result, query);
  if (pastEnd) redirect(withIntent(pastEnd));
  const routeKey = buildJobsUrl(query);

  // The brand header (title, search, location and count) belongs to the island,
  // which is deliberately not keyed by the route: it stays mounted across
  // navigations so a filter panel stays open while its changes apply live.
  return (
    <div className="flex flex-col gap-8">
      <React.Suspense fallback={null}><SavedJobReturnIntent /></React.Suspense>
      <JobsNavigationIsland routeKey={routeKey} query={query} total={result.ok ? result.data.total : undefined}>
        <JobsResults result={result} query={query} notice={notice} />
      </JobsNavigationIsland>
    </div>
  );
}
