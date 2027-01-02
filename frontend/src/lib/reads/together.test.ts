import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.unmock("@/lib/reads/together");
const { session } = vi.hoisted(() => ({ session: vi.fn() }));
vi.mock("@/lib/auth/action-session", () => ({ withOneSession: (run: () => Promise<unknown>) => { session(); return run(); } }));
import { MOST_READS } from "./model";
import { HOLD_MS, together } from "./together";
import { readTogether } from "./trip";

const later = <T,>() => { let done!: (value: T) => void, fail!: (reason: unknown) => void; const answer = new Promise<T>((resolve, reject) => { done = resolve; fail = reject; }); return { answer, done, fail }; };
beforeEach(() => session.mockClear());
afterEach(() => { vi.useRealTimers(); });

it("takes in one trip what is asked for at the same time, each with its own answer, and makes the same reading once", async () => {
  const name = vi.fn(async (id: string) => `name ${id}`), count = vi.fn(async () => 3);
  await expect(Promise.all([together(name, "a"), together(count), together(name, "b"), together(name, "a")])).resolves.toEqual(["name a", 3, "name b", "name a"]);
  expect(session).toHaveBeenCalledOnce(); expect(name).toHaveBeenCalledTimes(2); expect(count).toHaveBeenCalledOnce();
});
it("one that fails does not take the others with it", async () => {
  const wrong = async (): Promise<string> => { throw new Error("secret of the server"); }, right = async () => "here";
  const [one, other] = await Promise.allSettled([together(wrong), together(right)]);
  expect(one).toMatchObject({ status: "rejected", reason: { message: "The reading failed" } }); expect(other).toEqual({ status: "fulfilled", value: "here" });
});
it("what is asked for while a trip is away goes in the next one, all of it", async () => {
  const slow = later<string>(), first = together(() => slow.answer), quick = vi.fn(async (id: number) => id);
  await Promise.resolve(); const rest = [together(quick, 1), together(quick, 2)];
  await Promise.resolve(); expect(quick).not.toHaveBeenCalled(); expect(session).not.toHaveBeenCalled();
  slow.done("late"); await expect(first).resolves.toBe("late"); await expect(Promise.all(rest)).resolves.toEqual([1, 2]); expect(session).toHaveBeenCalledOnce();
});
it("a trip that never lands holds the others only for a moment", async () => {
  vi.useFakeTimers(); void together(() => new Promise<never>(() => {})); await Promise.resolve();
  const next = vi.fn(async () => "in time"), answer = together(next); await vi.advanceTimersByTimeAsync(HOLD_MS - 1); expect(next).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1); await expect(answer).resolves.toBe("in time");
});
it("without connection everybody is told, and the next ones leave again", async () => {
  session.mockImplementationOnce(() => { throw new TypeError("Failed to fetch"); }); const ask = vi.fn(async () => 1), other = vi.fn(async () => 2);
  const lost = await Promise.allSettled([together(ask), together(other)]); expect(lost.map(one => one.status)).toEqual(["rejected", "rejected"]); expect(ask).not.toHaveBeenCalled(); expect(other).not.toHaveBeenCalled();
  await expect(Promise.all([together(ask), together(other)])).resolves.toEqual([1, 2]);
});
it("a trip the server refuses, because one of its readings is of the page before, does not leave the others without an answer", async () => {
  session.mockImplementationOnce(() => { throw new Error("An error occurred in the Server Components render."); });
  const before = vi.fn(async (): Promise<string> => { throw new Error("of another page"); }), role = vi.fn(async (id: string) => `role ${id}`), count = vi.fn(async () => 3);
  const [lost, one, other] = await Promise.allSettled([together(before), together(role, "a"), together(count)]);
  expect(lost.status).toBe("rejected"); expect(one).toEqual({ status: "fulfilled", value: "role a" }); expect(other).toEqual({ status: "fulfilled", value: 3 });
  for (const asked of [before, role, count]) expect(asked).toHaveBeenCalledOnce();
});
it("no trip carries more than its limit, and the server refuses one that does", async () => {
  const ask = vi.fn(async (id: number) => id), many = Array.from({ length: MOST_READS + 5 }, (_, id) => id);
  await expect(Promise.all(many.map(id => together(ask, id)))).resolves.toEqual(many); expect(session).toHaveBeenCalledTimes(2);
  await expect(readTogether(many.map(id => ({ action: ask as never, args: [id] as never })))).rejects.toThrow("too many");
});
