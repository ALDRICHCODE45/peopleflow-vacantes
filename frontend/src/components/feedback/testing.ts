import { vi } from "vitest";
import type { ActionResultOptions, ToastType } from "./notify";

/**
 * What a feature told, by kind, for its own tests:
 * `vi.mock("@/components/feedback/notify", () => import("@/components/feedback/testing"))`.
 */
export const told: Record<ToastType, ReturnType<typeof vi.fn<(notice: ActionResultOptions) => void>>> = { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() };
export const notifyActionResult = (notice: ActionResultOptions) => told[notice.type](notice);
export const dismissActionResult = vi.fn<(key: string) => void>();
