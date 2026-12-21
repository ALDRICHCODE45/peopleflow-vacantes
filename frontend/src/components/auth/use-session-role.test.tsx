import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const role = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock("@/features/identity/session-role", () => ({ loadSessionRoleAction: role.load }));
import { useSessionRole } from "./use-session-role";

beforeEach(() => { role.load.mockReset(); });
afterEach(() => { vi.useRealTimers(); });

describe("useSessionRole", () => {
  it("is null without a valid session and never looks it up", () => {
    const { result } = renderHook(() => useSessionRole(false));
    expect(result.current).toBeNull();
    expect(role.load).not.toHaveBeenCalled();
  });

  it("loads, then reports the server role", async () => {
    role.load.mockResolvedValue("candidate");
    const { result } = renderHook(() => useSessionRole(true));
    expect(result.current).toBe("loading");
    await waitFor(() => expect(result.current).toBe("candidate"));
    expect(role.load).toHaveBeenCalledTimes(1);
  });

  it("treats an unexpected value as no role", async () => {
    role.load.mockResolvedValue("admin");
    const { result } = renderHook(() => useSessionRole(true));
    await waitFor(() => expect(result.current).toBeNull());
  });

  it("falls back to no role when the lookup never settles", async () => {
    vi.useFakeTimers();
    role.load.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useSessionRole(true));
    expect(result.current).toBe("loading");
    await act(async () => { await vi.advanceTimersByTimeAsync(8000); });
    expect(result.current).toBeNull();
  });

  it("forgets the role after the session ends", async () => {
    role.load.mockResolvedValue("recruiter");
    const { result, rerender } = renderHook(({ on }) => useSessionRole(on), { initialProps: { on: true } });
    await waitFor(() => expect(result.current).toBe("recruiter"));
    rerender({ on: false });
    await waitFor(() => expect(result.current).toBeNull());
  });
});
