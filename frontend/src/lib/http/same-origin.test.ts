import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isSameOriginRequest } from "./same-origin";
import { INTERNAL_URL, PUBLIC_ORIGIN, stubPublicOrigin } from "./same-origin.fixture";

// Amplify hands route handlers `request.url` on https://localhost:3000; the browser's Origin is the public one.
const request = (headers: Record<string, string> = {}) => new Request(`${INTERNAL_URL}/api/company/site/media`, { method: "POST", headers });

beforeEach(() => stubPublicOrigin());
afterEach(() => vi.unstubAllEnvs());

describe("isSameOriginRequest", () => {
  it("accepts the configured public Origin even when request.url reports another host", () => {
    expect(isSameOriginRequest(request({ origin: PUBLIC_ORIGIN }))).toBe(true);
    expect(isSameOriginRequest(request({ origin: PUBLIC_ORIGIN, "sec-fetch-site": "same-origin" }))).toBe(true);
  });

  it("keeps the current rule for a missing Origin: accepted unless the browser says cross-site", () => {
    expect(isSameOriginRequest(request())).toBe(true);
    expect(isSameOriginRequest(request({ "sec-fetch-site": "cross-site" }))).toBe(false);
  });

  it.each(["https://evil.test", "http://app.peopleflow.test", "https://app.peopleflow.test:8443", "null", INTERNAL_URL])("rejects a different Origin %s", origin => {
    expect(isSameOriginRequest(request({ origin }))).toBe(false);
  });

  it("rejects sec-fetch-site cross-site even with the public Origin", () => {
    expect(isSameOriginRequest(request({ origin: PUBLIC_ORIGIN, "sec-fetch-site": "cross-site" }))).toBe(false);
  });

  it("never derives authority from Host or x-forwarded-host", () => {
    const forged = new Request("https://evil.test/api/company/site/media", { method: "POST", headers: { origin: "https://evil.test", host: "evil.test", "x-forwarded-host": "evil.test", "x-forwarded-proto": "https" } });
    expect(isSameOriginRequest(forged)).toBe(false);
  });

  it.each(["https://APP.PeopleFlow.test/", "HTTPS://app.peopleflow.test"])("normalizes the configured URL %s through URL().origin", siteUrl => {
    stubPublicOrigin(siteUrl);
    expect(isSameOriginRequest(request({ origin: PUBLIC_ORIGIN }))).toBe(true);
  });

  it.each([undefined, "", "not a url", "https://app.peopleflow.test/path", "http://app.peopleflow.test"])("fails closed when NEXTAUTH_URL is %j", siteUrl => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXTAUTH_URL", siteUrl);
    expect(isSameOriginRequest(request({ origin: PUBLIC_ORIGIN }))).toBe(false);
    expect(isSameOriginRequest(request({ origin: "https://evil.test" }))).toBe(false);
  });

  it("reads an explicit environment when given one", () => {
    expect(isSameOriginRequest(request({ origin: PUBLIC_ORIGIN }), {})).toBe(false);
  });
});
