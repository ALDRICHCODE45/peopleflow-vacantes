import { afterEach, describe, expect, it, vi } from "vitest";
import { listItem, vacancyDetail } from "./public-fixtures";

vi.mock("../../../lib/api/server", async () => ({ requestJson: (await import("../../../lib/api/requestJson")).requestJson }));
vi.mock("@/lib/api/server", async () => ({ requestJson: (await import("../../../lib/api/requestJson")).requestJson }));
vi.mock("../../../lib/env/server", () => ({ serverEnv: { apiBaseUrl: "http://127.0.0.1:8080", siteUrl: "http://127.0.0.1:3000", apiTimeoutMs: 8000, sampleJobs: false } }));
vi.mock("@/lib/env/server", () => ({ serverEnv: { apiBaseUrl: "http://127.0.0.1:8080", siteUrl: "http://127.0.0.1:3000", apiTimeoutMs: 8000, sampleJobs: false } }));

import { listJobs } from "./listJobs";
import { getJob } from "./getJob";
import { listRelatedJobs } from "./listRelatedJobs";
import { parseJobsQuery } from "../url";

afterEach(() => { vi.unstubAllGlobals(); });

const json = (body: unknown) => ({ ok: true, status: 200, headers: new Headers({ "content-type": "application/json" }), json: async () => body, text: async () => JSON.stringify(body) });

// odd/tasks/public-board-chrome.md S7 (and L5 «Do not personalise /v2/jobs»): the board's HTML is shared at the CDN, so
// every public read it makes is anonymous: no Authorization, no cookie, no credentials, only `accept`.
describe("public /v2/jobs reads are anonymous", () => {
  it.each([
    ["the list", () => listJobs(parseJobsQuery("q=react")), { items: [listItem(vacancyDetail as never)], next_cursor: null, total: { count: 1, capped: false } }],
    ["the detail", () => getJob(vacancyDetail.id), vacancyDetail],
    ["related vacancies", () => listRelatedJobs({ limit: 3 } as never), { items: [], next_cursor: null }],
  ] as const)("%s", async (_, read, body) => {
    const fetchMock = vi.fn().mockResolvedValue(json(body));
    vi.stubGlobal("fetch", fetchMock);
    await read();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new URL(url).pathname).toMatch(/^\/v2\/jobs(?:\/|$)/);
    expect([...new Headers(init.headers).keys()]).toEqual(["accept"]);
    expect(init.credentials).toBeUndefined();
  });
});
