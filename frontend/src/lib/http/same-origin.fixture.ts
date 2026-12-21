import { vi } from "vitest";

/** Test-only: the deployed public origin (NEXTAUTH_URL) and the internal URL Amplify hands to route handlers. */
export const PUBLIC_ORIGIN = "https://app.peopleflow.test";
export const INTERNAL_URL = "https://localhost:3000";

/** A complete, valid auth environment, so `validateAuthEnv(process.env)` yields `siteUrl`. Undo with `vi.unstubAllEnvs()`. */
export function stubPublicOrigin(siteUrl: string = PUBLIC_ORIGIN): void {
  vi.stubEnv("PEOPLEFLOW_LOCAL_PREVIEW", "false");
  vi.stubEnv("NEXTAUTH_URL", siteUrl);
  vi.stubEnv("NEXTAUTH_SECRET", "test-secret-value");
  vi.stubEnv("COGNITO_CLIENT_ID", "test-client-id");
  vi.stubEnv("COGNITO_CLIENT_SECRET", "test-client-secret");
  vi.stubEnv("COGNITO_ISSUER", "https://cognito-idp.us-east-1.amazonaws.com/us-east-1_Test");
  vi.stubEnv("COGNITO_DOMAIN", "https://test.auth.us-east-1.amazoncognito.com");
}
