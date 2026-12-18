import * as React from "react";
import { UnavailableVacancyCard } from "@/features/candidate-applications/unavailable-vacancy";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ExploreDetail } from "../../../../features/jobs/related/ui";
import { readCompanyCareersHref, readCompanyVacancies, readRelatedCompany, readSimilarVacancies } from "../../../../features/jobs/related/read";
import { createVacanteDetailScope } from "./page-data";
import { applicationChannel } from "../../../../features/jobs/application/application-draft";
import { jobSocialMetadata } from "../../../../features/jobs/seo/job-posting";
import { JobPostingScript } from "../../../../features/jobs/seo/job-posting-script";
import { ApplicationChannelProvider } from "../../../../features/jobs/application/application-channel";
import { SessionHintProvider } from "../../../../features/identity/session-hint";

// The detail read is request-scoped: it runs on the Node server per request with live route params and is never cached by
// Next itself. The response is shared at the CDN for 60 s (next.config.ts, odd/tasks/public-board-chrome.md S7), so nothing
// here may read the viewer: no cookie, header or session.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type VacanteDetailPageProps = {
  params: Promise<{ jobId: string }>;
  // `origen=sitio` marks a visit from a company careers site; only the apply link carries it on.
  searchParams?: Promise<{ origen?: string | string[] }>;
};

/** Maximum plain-text description length emitted in metadata. */
const MAX_DESCRIPTION_LENGTH = 160;

/** Whitespace-collapsed, safely truncated plain-text description. */
function metaDescription(description: string): string {
  const collapsed = description.replace(/\s+/g, " ").trim();
  return collapsed.length > MAX_DESCRIPTION_LENGTH
    ? `${collapsed.slice(0, MAX_DESCRIPTION_LENGTH - 1)}…`
    : collapsed;
}

// React `cache` ties one fresh request-scoped scope to the current server
// render, so `generateMetadata` and the page share one QueryClient and issue
// exactly one detail read per request.
const getDetailScope = React.cache(createVacanteDetailScope);

export async function generateMetadata({
  params,
}: VacanteDetailPageProps): Promise<Metadata> {
  const { jobId } = await params;
  const result = await getDetailScope().metadata(jobId);

  if (result.kind === "unavailable_vacancy") return { title: result.vacancy.title, robots: { index: false, follow: true } };
  if (result.kind === "found") {
    // Loaded lazily so route collection during offline builds never triggers
    // the eager environment validation.
    const { serverEnv } = await import("../../../../lib/env/server");
    const description = metaDescription(result.job.description_plain);
    const canonical = new URL(`/vacantes/${jobId}`, serverEnv.siteUrl).toString();
    return {
      title: result.job.title,
      description,
      alternates: { canonical },
      ...jobSocialMetadata(result.job, canonical, description),
      robots: { index: true, follow: true },
    };
  }

  // Malformed identifiers and backend 404s render through the framework's
  // not-found document, which Next itself marks `noindex`; emitting robots
  // metadata here would duplicate that tag. Retryable failures hand the
  // response to the route error boundary under the same framework rule.
  return {};
}

export default async function VacanteDetailPage({
  params,
  searchParams,
}: VacanteDetailPageProps) {
  const { jobId } = await params;
  const result = await getDetailScope().read(jobId);

  // Malformed UUIDs never reach the API: `getJob` short-circuits them into the
  // same branded not-found outcome as a backend 404.
  if (result.kind === "notFound") {
    notFound();
  }

  // Retryable service/schema failures are never a branded 404: they surface
  // through the route-local retry boundary below.
  if (result.kind === "unavailable") {
    throw new Error("La vacante no pudo cargarse");
  }

  if (result.kind === "unavailable_vacancy") return <UnavailableVacancyCard vacancy={result.vacancy} headingLevel={1} careersHref={await readCompanyCareersHref(result.vacancy.company.id)} />;
  const channel = applicationChannel((await searchParams)?.origen);
  const { serverEnv } = await import("../../../../lib/env/server");
  // One company read feeds the «Sobre la empresa» card and the JSON-LD careers URL.
  const company = readRelatedCompany(result.job);
  // Layout only (S2, L11): the browser reads the role hint, so this HTML is the same for every viewer (S7).
  return <SessionHintProvider><ApplicationChannelProvider channel={channel}><JobPostingScript job={result.job} company={company} siteUrl={serverEnv.siteUrl} /><ExploreDetail job={result.job} company={company} companyVacancies={readCompanyVacancies(result.job)} similar={readSimilarVacancies(result.job)} /></ApplicationChannelProvider></SessionHintProvider>;
}
