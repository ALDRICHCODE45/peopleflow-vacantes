import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Every production source file under `src/` (test files excluded). */
function productionFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return productionFiles(full);
    return /\.(ts|tsx|mjs|js)$/.test(entry) && !/\.test\./.test(entry)
      ? [full]
      : [];
  });
}

const SRC = join(process.cwd(), "src");
const rel = (file: string) => file.slice(SRC.length + 1);
const source = (file: string) => readFileSync(file, "utf8");
const files = productionFiles(SRC);

describe("single application-facing request path", () => {
  it("builds no redirect of a route handler from the address of the request", () => {
    // Behind the hosting that address is the server's own («https://localhost:3000»): it sent every candidate with an evaluation
    // link nowhere, and no test saw it. A relative Location is resolved by the browser. The middleware is another matter: Next
    // turns its redirects into relative ones.
    const guilty = files.filter(file => /\/route\.tsx?$/.test(file) && /redirect\([^;]*new URL\([^;]*\b_?req(uest)?\.(url|nextUrl)/.test(source(file)));
    expect(guilty.map(rel)).toEqual([]);
  });

  it("calls fetch only inside guarded transports and fixed same-origin upload/bootstrap adapters", () => {
    const fetchCallers = files.filter((file) => /\bfetch\(/.test(source(file)));
    expect(fetchCallers.map(rel).sort()).toEqual([
      "app/(auth)/empresa/bootstrap-local/bootstrap-local-panel.tsx",
      "app/media/sitios/[id]/route.ts",
      "features/audit-log/client.ts",
      "features/audit-log/export-button.tsx",
      // Bodyless PUT 204 (mark a company message read), server-only to the configured origin.
      // The picture a member made of themselves (a PNG with a limit), server-only to the configured origin.
      "features/avatars/client.ts",
      "features/candidate-applications/client.ts",
      "features/candidate-cvs/file-client.ts",
      "features/candidate-cvs/upload.ts",
      // First-page CV preview (pdf.js): fixed same-origin CV file route, no redirects.
      "features/candidate/cvs/pdf-page.ts",
      // Client portal: the browser's fixed same-origin routes under /portal, and their server-only relay to the configured origin.
      "features/client-portal/api.ts",
      "features/client-portal/relay.ts",
      // Bodyless DELETE 204 (remove a client's contact), server-only to the configured origin.
      "features/clients/call.ts",
      "features/company-metrics/detail/export-button.tsx",
      "features/company-metrics/export-client.ts",
      "features/company-site/api/file-client.ts",
      // Direct uploads: server-only create/complete to the configured API origin and exact endpoints, no redirects.
      "features/company-site/api/upload-client.ts",
      // Browser create/complete through the fixed same-origin relays; the file itself goes by XHR PUT to S3.
      "features/company-site/direct-upload.ts",
      "features/company-site/upload.ts",
      // Company logo: bodyless DELETE 204, server-only to the configured origin, no redirects (PUT goes through requestJson).
      "features/employer-company/api/logo-client.ts",
      "features/employer-dashboard/export-client.ts",
      "features/employer-team/client.ts",
      "features/geo/use-geo-catalog.ts",
      // Whoever is invited to an interview: the browser's fixed same-origin routes under /entrevista, and their server-only relay.
      "features/interview-guest/api.ts",
      "features/interview-guest/relay.ts",
      "features/languages/use-language-catalog.ts",
      "features/manual-intake/file-client.ts",
      "features/manual-intake/upload.ts",
      // Email unsubscribe (L23): raw one-click body and Retry-After, server-only to the configured origin, no session.
      "features/notifications/client.ts",
      "features/org-candidates/cv/cv-client.ts",
      "features/org-candidates/cv/upload.ts",
      "features/org-candidates/detail/file-client.ts",
      "features/pipeline-movement/file-client.ts",
      // Candidate consent/answer 204 and Retry-After: validated segments, configured-origin guard.
      "features/psychometrics/client.ts",
      // Bodyless DELETE 204 and bounded list bodies (saved vacancies), server-only to the configured origin.
      "features/saved-vacancies/client.ts",
      "features/stakeholder-invitations/client.ts",
      // Bodyless DELETE 204 (clear a checklist mark), same-origin guarded like employer-team.
      "features/vacancy-checklist/client.ts",
      // Document upload/download (multipart stream and attachment), server-only to the configured origin.
      "features/vacancy-documents/binary-client.ts",
      "lib/api/requestJson.ts",
      // Embedded auth (A4.1): unsigned awsJson1_1 calls to the Cognito IdP endpoint derived from validated
      // server config (COGNITO_ISSUER region, loopback-only override in test/local preview), server-only.
      "lib/auth/cognito/transport.ts",
    ]);
  });

  it("reads the CV preview only from the fixed same-origin CV file route, without following redirects", () => {
    const preview = source(join(SRC, "features/candidate/cvs/pdf-page.ts"));
    expect(preview.match(/\bfetch\(/g) ?? []).toHaveLength(1);
    const call = preview.slice(preview.indexOf("fetch("), preview.indexOf("signal });") + "signal });".length);
    expect(call).toContain("fetch(`/api/candidate/cvs/${encodeURIComponent(cv.id)}/file`,");
    expect(call).toContain('credentials: "same-origin"');
    expect(call).toContain('redirect: "error"');
  });

  it("keeps the client portal on same-origin routes in the browser and its two tokens in the server-only relay", () => {
    const browser = source(join(SRC, "features/client-portal/api.ts"));
    expect(browser.match(/\bfetch\(/g) ?? []).toHaveLength(2);
    expect(browser).toContain("fetch(`/portal/api/${path}`");
    expect(browser).toContain("fetch(cvPath(id),");
    expect(browser.match(/redirect: "error"/g)).toHaveLength(2);
    expect(browser).not.toMatch(/https?:\/\/|lib\/api\/|lib\/auth|authorization|cookie:|x-pf-portal/i);
    const relay = source(join(SRC, "features/client-portal/relay.ts"));
    expect(relay).toContain('import "server-only"');
    expect(relay.match(/\bfetch\(target\.url, \{/g)).toHaveLength(relay.match(/\bfetch\(/g)!.length);
    expect(relay.match(/redirect: "error"/g)).toHaveLength(relay.match(/\bfetch\(/g)!.length);
    expect(source(join(SRC, "app/(public)/portal/api/[...path]/route.ts"))).not.toMatch(/\bfetch\(/);
  });

  it("keeps the page of an interview on same-origin routes in the browser and its secret in the server-only relay", () => {
    const browser = source(join(SRC, "features/interview-guest/api.ts"));
    expect(browser.match(/\bfetch\(/g) ?? []).toHaveLength(1);
    expect(browser).toContain("fetch(`/entrevista/api/${link}/${what}`");
    expect(browser).toContain('redirect: "error"');
    expect(browser).not.toMatch(/https?:\/\/|lib\/api\/|lib\/auth|authorization|cookie:|x-pf-interview/i);
    const relay = source(join(SRC, "features/interview-guest/relay.ts"));
    expect(relay).toContain('import "server-only"');
    expect(relay.match(/\bfetch\(/g)).toHaveLength(1);
    expect(relay).toContain("fetch(target.url, {");
    expect(relay).toContain('redirect: "error"');
    expect(source(join(SRC, "app/(public)/entrevista/api/[...path]/route.ts"))).not.toMatch(/\bfetch\(/);
  });

  it("lets the browser read the public geo catalog only through its same-origin routes, without credentials", () => {
    const hook = source(join(SRC, "features/geo/use-geo-catalog.ts"));
    expect(hook).toContain("fetch(`/api/geo/${key}`");
    expect(hook).toContain('credentials: "omit"');
    expect(hook).not.toMatch(/https?:\/\/|lib\/api\/|lib\/auth|authorization|cookie:/i);
    const client = source(join(SRC, "features/geo/client.ts"));
    expect(client).toContain('import "server-only"');
  });

  it("lets the browser read languages only through its fixed same-origin route without credentials", () => {
    const hook = source(join(SRC, "features/languages/use-language-catalog.ts"));
    expect(hook).toContain('fetch("/api/catalogs/languages"');
    expect(hook).toContain('credentials: "omit"');
    expect(hook).not.toMatch(/https?:\/\/|lib\/api\/|lib\/auth|authorization|cookie:/i);
    expect(source(join(SRC, "features/languages/client.ts"))).toContain('import "server-only"');
    expect(source(join(SRC, "app/api/catalogs/languages/route.ts"))).not.toMatch(/\bfetch\(|lib\/auth/);
  });

  it("lets the temporary bootstrap panel fetch only its same-origin identity routes", () => {
    const panel = source(join(SRC, "app/(auth)/empresa/bootstrap-local/bootstrap-local-panel.tsx"));
    expect(panel).not.toMatch(/https?:\/\//);
    expect(panel).not.toMatch(/lib\/api\//);
    const endpoints = panel.match(/"\/api\/[^"]*"/g) ?? [];
    expect(endpoints.sort()).toEqual([
      '"/api/auth/local-bootstrap/apply"',
      '"/api/auth/local-bootstrap/nonce"',
      '"/api/auth/local-bootstrap/stage"',
    ]);
  });

  it("creates candidate accounts through server actions, never a client fetch to Cognito or the API", () => {
    const controls = source(join(SRC, "components/auth/CandidateAuthControls.tsx"));
    expect(controls).not.toMatch(/\bfetch\(/);
    expect(controls).not.toMatch(/https?:\/\/|lib\/api\/|authorization/i);
    const actions = source(join(SRC, "lib/auth/sign-up/actions.ts"));
    expect(actions).toMatch(/^["']use server["']/m);
  });

  it("keeps CV browser uploads fixed to one same-origin route and the file adapter server-only", () => {
    const upload = source(join(SRC, "features/candidate-cvs/upload.ts"));
    expect(upload).toContain('fetch("/api/candidate/cvs"');
    expect(upload).not.toMatch(/https?:\/\/|lib\/auth|authorization|cookie:/);
    const adapter = source(join(SRC, "features/candidate-cvs/file-client.ts"));
    expect(adapter).toContain('import "server-only"');
    expect(adapter).toContain('redirect: "error"');
    expect(adapter).toContain('cache: "no-store"');
  });

  it.each(["features/employer-company/api/logo-client.ts", "features/employer-team/client.ts", "features/org-candidates/cv/cv-client.ts", "features/org-candidates/detail/file-client.ts", "features/psychometrics/client.ts", "features/saved-vacancies/client.ts", "features/audit-log/client.ts", "features/company-metrics/export-client.ts", "features/employer-dashboard/export-client.ts", "features/stakeholder-invitations/client.ts", "features/vacancy-documents/binary-client.ts", "features/notifications/client.ts", "lib/auth/cognito/transport.ts"])("keeps the %s fetch adapter server-only with the same fetch guards", file => {
    const adapter = source(join(SRC, file));
    expect(adapter).toContain('import "server-only"');
    expect(adapter).toContain('redirect: "error"');
    expect(adapter).toContain('cache: "no-store"');
  });

  it("keeps document browser uploads on the same-origin BFF routes, without credentials of their own", () => {
    const upload = source(join(SRC, "features/vacancy-documents/ui/upload-client.ts"));
    expect(upload).toContain("/api/company/job-drafts/");
    expect(upload).not.toMatch(/https?:\/\/|lib\/api\/|lib\/auth|authorization|cookie:/i);
  });

  it("keeps the recruiter participation CV adapter server-only with the same fetch guards", () => {
    const adapter = source(join(SRC, "features/pipeline-movement/file-client.ts"));
    expect(adapter).toContain('import "server-only"');
    expect(adapter).toContain('redirect: "error"');
    expect(adapter).toContain('cache: "no-store"');
  });

  it("keeps the audit export download fixed to its same-origin route without credentials in the browser", () => {
    const button = source(join(SRC, "features/audit-log/export-button.tsx"));
    expect(button).toContain('credentials: "same-origin"');
    expect(button).not.toMatch(/https?:\/\/|lib\/auth|authorization|cookie:/);
    expect(source(join(SRC, "app/api/company/audit-events/export/route.ts"))).not.toMatch(/\bfetch\(/);
  });

  it("keeps the metrics export download fixed to its same-origin route without credentials in the browser", () => {
    const button = source(join(SRC, "features/company-metrics/detail/export-button.tsx"));
    expect(button).toContain("`/api/company/metrics/${state.kind}/export?");
    expect(button).toContain('credentials: "same-origin"');
    expect(button).not.toMatch(/https?:\/\/|lib\/auth|authorization|cookie:/);
    expect(source(join(SRC, "app/api/company/metrics/[kind]/export/route.ts"))).not.toMatch(/\bfetch\(/);
  });

  it("keeps the dashboard export download fixed to its same-origin route through the shared button, without credentials in the browser", () => {
    const button = source(join(SRC, "features/employer-dashboard/detail/export-button.tsx"));
    expect(button).toContain("`/api/company/dashboard/${state.kind}/export?");
    expect(button).toContain('from "@/features/company-metrics/detail/export-button"');
    expect(button).not.toMatch(/\bfetch\(|https?:\/\/|lib\/auth|authorization|cookie:/);
    expect(source(join(SRC, "app/api/company/dashboard/[kind]/export/route.ts"))).not.toMatch(/\bfetch\(/);
  });

  it("keeps the manual-intake upload fixed to its same-origin route and the backend call server-only", () => {
    const upload = source(join(SRC, "features/manual-intake/upload.ts"));
    expect(upload).toContain("fetch(`/api/company/manual-candidates/${encodeURIComponent(vacancyId)}`");
    expect(upload).not.toMatch(/https?:\/\/|lib\/auth|authorization|cookie:/);
    const adapter = source(join(SRC, "features/manual-intake/file-client.ts"));
    expect(adapter).toContain('import "server-only"');
    expect(adapter).toContain('redirect: "error"');
    expect(adapter).toContain('cache: "no-store"');
    expect(source(join(SRC, "app/api/company/manual-candidates/[vacancyId]/route.ts"))).not.toMatch(/\bfetch\(/);
  });

  it.each(["features/employer-dashboard/client.ts", "features/org-candidates/contacts/contacts-client.ts", "features/org-candidates/edit/edit-client.ts", "features/org-candidates/history/history-client.ts", "features/org-candidates/summary/summary-client.ts", "features/vacancy-team/api-client.ts", "features/vacancy-assignments/api-client.ts", "features/talent-base-visibility/client.ts", "features/company-metrics/client.ts", "features/vacancy-replacement/client.ts"])("keeps %s server-only through the shared transport", file => {
    const client = source(join(SRC, file));
    expect(client).toContain('import "server-only"');
    expect(client).toContain('from "@/lib/api/server"');
    expect(client).not.toMatch(/\bfetch\(/);
  });

  it("keeps own assignment history behind the authenticated read boundary", () => {
    const client = source(join(SRC, "features/vacancy-assignments/api-client.ts"));
    expect(client).toContain("/v2/me/vacancy-assignments/history");
    expect(client).toContain("historySchema.parse(value)");
    const actions = source(join(SRC, "features/vacancy-assignments/actions.ts"));
    expect(actions).toContain('"use server"');
    expect(actions).toContain("getActionAccessToken()");
    expect(actions).not.toMatch(/\bfetch\(|lib\/api\//);
    expect(source(join(SRC, "features/vacancy-assignments/action-client.ts"))).not.toMatch(/\bfetch\(|lib\/api\/|lib\/auth\//);
  });

  it("keeps member preview and offboard under the authenticated membership boundary", () => {
    const client = source(join(SRC, "features/employer-team/client.ts"));
    expect(client).toContain('`/me/company/members/${id}/${write ? "offboard" : "offboard-preview"}`');
    expect(client).toContain('"idempotency-key": write.key');
    expect(client).toContain("offboardResultSchema.parse(value)");
    const actions = source(join(SRC, "features/employer-team/actions.ts"));
    expect(actions).toContain('"use server"');
    expect(actions).toContain("getActionAccessToken()");
    expect(actions).toContain("export async function previewOffboardAction");
    expect(actions).toContain("export async function offboardMemberAction");
    expect(actions).not.toMatch(/\bfetch\(|lib\/api\//);
    const browser = source(join(SRC, "features/employer-team/offboard-action-client.ts"));
    expect(browser).not.toMatch(/\bfetch\(|lib\/api\/|lib\/auth\//);
  });

  it("keeps all six team writes behind the authenticated server action and guarded transport", () => {
    const client = source(join(SRC, "features/vacancy-team/api-client.ts"));
    for (const path of ['"/members"', '`/members/${write.userId}/remove`', '`/members/${write.userId}`', '"/reassign-responsible"']) expect(client).toContain(path);
    for (const header of ['"if-match"', '"idempotency-key"']) expect(client).toContain(header);
    expect(client).toContain('write.kind === "mode" ? "PUT" : write.kind === "deadline" ? "PATCH" : "POST"');
    const actions = source(join(SRC, "features/vacancy-team/actions.ts"));
    expect(actions).toContain('"use server"');
    expect(actions).toContain("getActionAccessToken()");
    expect(actions.match(/export async function (\w+)/g)).toEqual([
      "export async function writeTeamAction", "export async function loadTeamAction", "export async function loadTeamHistoryAction", "export async function loadTeamMembersAction", "export async function loadTeamCalendarAction",
    ]);
    expect(actions).not.toMatch(/\bfetch\(|lib\/api\//);
  });

  it("keeps placement credit reads and corrections on the authenticated participation boundary", () => {
    const client = source(join(SRC, "features/pipeline-movement/client.ts"));
    expect(client).toContain('import "server-only"');
    expect(client).toContain('from "@/lib/api/server"');
    expect(client).toContain('`participations/${input.participationId}/placement-credits`');
    expect(client).toContain('/participations/${input.participationId}/placement-credits/${input.creditId}/${input.action}');
    expect(client).toContain('"idempotency-key": input.idempotencyKey');
    expect(client).not.toMatch(/\bfetch\(/);
    const actions = source(join(SRC, "features/pipeline-movement/actions.ts"));
    expect(actions).toContain('"use server"');
    expect(actions).toContain("getActionAccessToken()");
    expect(actions.match(/export async function (\w+)/g)).toEqual([
      "export async function loadBoardAction", "export async function loadParticipationAction", "export async function loadHistoryAction",
      "export async function loadPlacementCreditsAction", "export async function correctPlacementCreditAction", "export async function moveParticipationAction",
      "export async function setParticipationSubstateAction", "export async function discardParticipationAction", "export async function recoverParticipationAction",
    ]);
    expect(actions).not.toMatch(/\bfetch\(|lib\/api\//);
  });

  it("keeps corrected CV uploads on the bounded same-origin route and server actions behind the file client", () => {
    const upload = source(join(SRC, "features/org-candidates/cv/upload.ts"));
    expect(upload).toContain("fetch(candidateCvHref(candidate, participationId)");
    expect(upload).toContain('credentials: "same-origin"');
    expect(upload).not.toMatch(/https?:\/\/|lib\/auth|authorization|cookie:/);
    const actions = source(join(SRC, "features/org-candidates/cv/cv-actions.ts"));
    expect(actions).toContain('from "./cv-client"');
    expect(actions).not.toMatch(/\bfetch\(|lib\/api\//);
    const route = source(join(SRC, "app/api/company/candidates/[kind]/[id]/participations/[participationId]/cv/route.ts"));
    expect(route).toContain("readBoundedBody(request.body, CV_ENVELOPE_CAP");
    expect(route).not.toMatch(/\bfetch\(/);
  });

  it("keeps careers-site uploads on a fixed same-origin route and backend calls server-only", () => {
    const upload = source(join(SRC, "features/company-site/upload.ts"));
    expect(upload).toContain('fetch("/api/company/site/media"');
    expect(upload).toContain('credentials: "same-origin"');
    expect(upload).not.toMatch(/https?:\/\/|lib\/auth|authorization|cookie:|credentials: "include"/);
    const adapter = source(join(SRC, "features/company-site/api/file-client.ts"));
    expect(adapter).toContain('import "server-only"');
    expect(adapter).toContain('redirect: "error"');
    expect(adapter).toContain('cache: "no-store"');
    expect(adapter).toContain('"/v2/me/company/site/media"');
    const route = source(join(SRC, "app/api/company/site/media/route.ts"));
    expect(route).toContain("getActionAccessToken()");
    expect(route).toContain("readBoundedBody(request.body, CAP");
    expect(route).not.toMatch(/\bfetch\(/);
  });

  it("keeps the careers-site media proxy anonymous, fixed to the media path and without redirects", () => {
    const route = source(join(SRC, "app/media/sitios/[id]/route.ts"));
    expect(route).toContain('credentials: "omit"');
    expect(route).toContain('redirect: "error"');
    expect(route).toContain("`/v2/company-sites/media/${id}`");
    expect(route).toMatch(/z\.string\(\)\.uuid\(\)\.safeParse\(id\)/);
    expect(route).not.toMatch(/cookies\(|authorization/i);
    // Hero videos stream in byte ranges (slice B): the only request header the proxy may read is
    // `range`, and it may forward nothing else upstream — never cookies, auth or other headers.
    const reads = route.match(/request\.headers\.[a-zA-Z]+\([^)]*\)/g) ?? [];
    expect(reads).toEqual(['request.headers.get("range")']);
    expect(route).not.toMatch(/request\.headers(?!\.get\("range"\))/);
    const forwarded = route.match(/headers: \{ range \}/g) ?? [];
    expect(forwarded).toHaveLength(1);
  });

  it("keeps the email unsubscribe anonymous: proxy headers only, no session, cookies or redirects", () => {
    const client = source(join(SRC, "features/notifications/client.ts"));
    expect(client.match(/\bfetch\(/g) ?? []).toHaveLength(1);
    expect(client).toContain('"/v2/notifications/unsubscribe"');
    expect(client).toContain('credentials: "omit"');
    expect(client).toContain('from "@/lib/audit/forward"');
    const route = source(join(SRC, "app/api/notificaciones/baja/route.ts"));
    expect(route).not.toMatch(/\bfetch\(|cookies\(|lib\/auth|authorization|getActionAccessToken|sec-fetch-site/i);
  });

  it("reaches the transport only through the guarded API functions", () => {
    const importers = files.filter((file) =>
      /lib\/api\/server"/.test(source(file)),
    );
    expect(importers.map(rel).sort()).toEqual([
      "features/audit-log/client.ts",
      "features/candidate-applications/client.ts",
      "features/candidate-cvs/client.ts",
      "features/candidate/profile-client.ts",
      "features/client-portal/server.ts",
      "features/clients/call.ts",
      "features/company-metrics/client.ts",
      "features/company-site/api/client.ts",
      "features/company-site/public/read.ts",
      "features/employer-company/api/company-client.ts",
      "features/employer-company/api/logo-client.ts",
      "features/employer-dashboard/client.ts",
      "features/employer-team/client.ts",
      "features/employer-vacancies/vacancy-permissions-client.ts",
      "features/geo/client.ts",
      "features/identity/candidate-account-client.ts",
      "features/identity/employer-account-client.ts",
      "features/identity/me-client.ts",
      "features/interview-guest/server.ts",
      "features/jobs/api/getJob.ts",
      "features/jobs/api/listJobs.ts",
      "features/jobs/api/listRelatedJobs.ts",
      "features/jobs/drafts/api/client-v2.ts",
      "features/jobs/drafts/api/client.ts",
      "features/jobs/drafts/list/client.ts",
      "features/jobs/drafts/pipeline/client.ts",
      "features/jobs/drafts/pipeline/delivery-client.ts",
      "features/jobs/drafts/pipeline/management-client.ts",
      "features/jobs/drafts/pipeline/publication-client.ts",
      "features/jobs/drafts/pipeline/substates-client.ts",
      "features/jobs/drafts/requesters/client.ts",
      "features/languages/client.ts",
      "features/manual-intake/client.ts",
      "features/notifications/client.ts",
      "features/org-candidates/client.ts",
      "features/org-candidates/contacts/contacts-client.ts",
      "features/org-candidates/detail/detail-client.ts",
      "features/org-candidates/edit/edit-client.ts",
      "features/org-candidates/history/history-client.ts",
      "features/org-candidates/summary/summary-client.ts",
      "features/pipeline-movement/client.ts",
      "features/psychometrics/client.ts",
      "features/stakeholder-invitations/client.ts",
      "features/stakeholder-vacancies/client.ts",
      "features/talent-base-visibility/client.ts",
      "features/vacancy-assignments/api-client.ts",
      "features/vacancy-checklist/client.ts",
      "features/vacancy-documents/client.ts",
      "features/vacancy-lifecycle/client.ts",
      "features/vacancy-replacement/client.ts",
      "features/vacancy-team/api-client.ts",
      "lib/auth/backend-check.ts",
    ]);
    // The transport module is imported only by guarded API functions and the guarded façade.
    const transportImporters = files.filter(
      (file) =>
        /from "[^"]*lib\/api\/(?:server|requestJson)"/.test(source(file)) ||
        /from "\.\/requestJson"/.test(source(file)),
    );
    expect(transportImporters.map(rel).sort()).toEqual([
      "features/audit-log/client.ts",
      "features/candidate-applications/client.ts",
      "features/candidate-cvs/client.ts",
      "features/candidate/profile-client.ts",
      "features/client-portal/server.ts",
      "features/clients/call.ts",
      "features/company-metrics/client.ts",
      "features/company-site/api/client.ts",
      "features/company-site/public/read.ts",
      "features/employer-company/api/company-client.ts",
      "features/employer-company/api/logo-client.ts",
      "features/employer-dashboard/client.ts",
      "features/employer-team/client.ts",
      "features/employer-vacancies/vacancy-permissions-client.ts",
      "features/geo/client.ts",
      "features/identity/candidate-account-client.ts",
      "features/identity/employer-account-client.ts",
      "features/identity/me-client.ts",
      "features/interview-guest/server.ts",
      "features/jobs/api/getJob.ts",
      "features/jobs/api/listJobs.ts",
      "features/jobs/api/listRelatedJobs.ts",
      "features/jobs/drafts/api/client-v2.ts",
      "features/jobs/drafts/api/client.ts",
      "features/jobs/drafts/list/client.ts",
      "features/jobs/drafts/pipeline/client.ts",
      "features/jobs/drafts/pipeline/delivery-client.ts",
      "features/jobs/drafts/pipeline/management-client.ts",
      "features/jobs/drafts/pipeline/publication-client.ts",
      "features/jobs/drafts/pipeline/substates-client.ts",
      "features/jobs/drafts/requesters/client.ts",
      "features/languages/client.ts",
      "features/manual-intake/client.ts",
      "features/notifications/client.ts",
      "features/org-candidates/client.ts",
      "features/org-candidates/contacts/contacts-client.ts",
      "features/org-candidates/detail/detail-client.ts",
      "features/org-candidates/edit/edit-client.ts",
      "features/org-candidates/history/history-client.ts",
      "features/org-candidates/summary/summary-client.ts",
      "features/pipeline-movement/client.ts",
      "features/psychometrics/client.ts",
      "features/stakeholder-invitations/client.ts",
      "features/stakeholder-vacancies/client.ts",
      "features/talent-base-visibility/client.ts",
      "features/vacancy-assignments/api-client.ts",
      "features/vacancy-checklist/client.ts",
      "features/vacancy-documents/client.ts",
      "features/vacancy-lifecycle/client.ts",
      "features/vacancy-replacement/client.ts",
      "features/vacancy-team/api-client.ts",
      "lib/api/server.ts",
      "lib/auth/backend-check.ts",
    ]);
  });

  it("allows only identity handlers, the candidate/recruiter CV file boundaries and the public geo catalog, not client stores", () => {
    const handlers = files.filter((file) => file.endsWith("route.ts"));
    expect(handlers.map(rel).sort()).toEqual([
      // Whoever is invited to an interview: the link of the email (cookie and redirect only) and the thin handler of its relay.
      "app/(public)/entrevista/[token]/route.ts",
      "app/(public)/entrevista/api/[...path]/route.ts",
      "app/(public)/evaluacion/[token]/route.ts",
      // Client portal: the link of the email (cookie and redirect only) and the thin handler of its relay.
      // …and its «stop reminders» twin: opening it only redirects; its POST is a mail program's one-click (RFC 8058).
      "app/(public)/portal/[token]/recordatorios/route.ts",
      "app/(public)/portal/[token]/route.ts",
      "app/(public)/portal/api/[...path]/route.ts",
      "app/api/auth/[...nextauth]/route.ts",
      "app/api/auth/backend-check/route.ts",
      "app/api/auth/cognito/logout/route.ts",
      "app/api/auth/local-bootstrap/apply/route.ts",
      "app/api/auth/local-bootstrap/nonce/route.ts",
      "app/api/auth/local-bootstrap/stage/route.ts",
      "app/api/candidate/cvs/[id]/file/route.ts",
      "app/api/candidate/cvs/route.ts",
      "app/api/catalogs/languages/route.ts",
      "app/api/company/approvals/[approvalId]/cv/route.ts",
      "app/api/company/audit-events/export/route.ts",
      "app/api/company/avatars/[user]/route.ts",
      "app/api/company/candidates/[kind]/[id]/participations/[participationId]/cv/original/route.ts",
      "app/api/company/candidates/[kind]/[id]/participations/[participationId]/cv/route.ts",
      "app/api/company/dashboard/[kind]/export/route.ts",
      "app/api/company/job-drafts/[draftId]/document-links/[linkId]/file/route.ts",
      "app/api/company/job-drafts/[draftId]/documents/[documentId]/file/route.ts",
      "app/api/company/job-drafts/[draftId]/documents/[documentId]/versions/[version]/file/route.ts",
      "app/api/company/job-drafts/[draftId]/documents/[documentId]/versions/route.ts",
      "app/api/company/job-drafts/[draftId]/documents/route.ts",
      "app/api/company/job-drafts/[draftId]/participations/[participationId]/document-links/[linkId]/file/route.ts",
      "app/api/company/job-drafts/[draftId]/participations/[participationId]/documents/[documentId]/file/route.ts",
      "app/api/company/job-drafts/[draftId]/participations/[participationId]/documents/[documentId]/versions/[version]/file/route.ts",
      "app/api/company/job-drafts/[draftId]/participations/[participationId]/documents/[documentId]/versions/route.ts",
      "app/api/company/job-drafts/[draftId]/participations/[participationId]/documents/route.ts",
      "app/api/company/manual-candidates/[vacancyId]/route.ts",
      "app/api/company/metrics/[kind]/export/route.ts",
      "app/api/company/site/media/route.ts",
      "app/api/company/site/media/uploads/[id]/complete/route.ts",
      "app/api/company/site/media/uploads/route.ts",
      "app/api/company/vacancies/[vacancyId]/participations/[participationId]/cv/original/route.ts",
      "app/api/company/vacancies/[vacancyId]/participations/[participationId]/cv/route.ts",
      "app/api/geo/countries/mx/postal-codes/[cp]/route.ts",
      "app/api/geo/countries/mx/states/[state]/municipalities/route.ts",
      "app/api/geo/countries/mx/states/route.ts",
      "app/api/geo/countries/route.ts",
      "app/api/notificaciones/baja/route.ts",
      "app/media/sitios/[id]/route.ts",
      "app/route.ts",
    ]);
    for (const handler of handlers) {
      expect(source(handler)).not.toMatch(/lib\/api\/(?:server|requestJson)/);
    }
    for (const file of files)
      expect(source(file).toLowerCase()).not.toContain("zustand");
  });
});
