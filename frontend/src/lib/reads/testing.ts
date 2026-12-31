import { vi } from "vitest";

// A test of a screen asks each reading on its own: which ones share a trip is not of that screen (together.test.ts).
vi.mock("@/lib/reads/together", () => ({ together: <A extends unknown[], R>(action: (...args: A) => R, ...args: A) => action(...args) }));
