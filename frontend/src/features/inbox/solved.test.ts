import { expect, it } from "vitest";
import { submission } from "@/features/client-submissions/testing";
import { boardFixture } from "@/features/pipeline-movement/board-fixture";
import type { InboxItem } from "./model";
import { isSolved } from "./solved";
import { approvalItem, inboxItem } from "./testing";

const candidate = { participation_id: "person", full_name: "Ana Pérez", submission_id: "s1", business_days_in_stage: 8 };
const AT = "2026-10-20T12:00:00Z";
const item = (kind: InboxItem["kind"]) => inboxItem({ kind, at: AT, candidates: [candidate], stage: { id: "new", name: "Entrada" } });
const world = (person: object = {}, sent: object = {}) => {
  const board = boardFixture();
  board.participations[0] = { ...board.participations[0], ...person };
  return [board, new Map([["person", submission({ id: "s1", participation_id: "person", ...sent })]])] as const;
};

it.each([
  ["question", {}, { has_unanswered_messages: true }, false], ["question", {}, { has_unanswered_messages: false }, true], ["question", {}, { id: "s2", has_unanswered_messages: true }, true],
  ["to_move", {}, { status: "approved" }, false], ["to_move", { moved_at: "2026-10-20T12:00:01Z" }, { status: "approved" }, true],
  ["declined", {}, { status: "rejected" }, false], ["declined", { discard: {} }, { status: "rejected" }, true], ["declined", {}, { id: "s2" }, true],
  ["stalled", {}, { status: "withdrawn" }, false], ["stalled", { stage_id: "screen" }, { status: "withdrawn" }, true], ["stalled", {}, { status: "sent" }, true],
  ["overdue", {}, { status: "sent" }, false], ["overdue", {}, { status: "approved" }, true], ["undelivered", {}, { status: "withdrawn" }, true], ["waiting", {}, { status: "sent" }, false],
] as const)("%s with %o and %o: %s", (kind, person, sent, solved) => {
  const [board, latest] = world(person, sent);
  expect(isSolved(item(kind), candidate, board, latest)).toBe(solved);
});
it("is over when the person is no longer in the vacancy", () => {
  const [board, latest] = world();
  expect(isSolved(item("question"), { ...candidate, participation_id: "other" }, board, latest)).toBe(true);
});

it("closes how an interview went when they are moved or discarded after it, and leaves the rest to the interview itself", () => {
  const solved = (kind: InboxItem["kind"], person: object) => { const [board, latest] = world(person); return isSolved(item(kind), candidate, board, latest); };
  for (const kind of ["interview_how", "interview_next"] as const) {
    expect(solved(kind, { moved_at: "2026-10-19T12:00:00Z" })).toBe(false);
    expect(solved(kind, { moved_at: "2026-10-21T12:00:00Z" })).toBe(true);
  }
  for (const kind of ["interview_declined", "interview_no_link", "interview_unconfirmed", "interview_left"] as const) expect(solved(kind, { moved_at: "2026-10-21T12:00:00Z" })).toBe(false);
});

it("closes a proposal once anything happens to them, and an arrival when they leave the column", () => {
  const solved = (kind: InboxItem["kind"], person: object) => { const [board, latest] = world(person); return isSolved(item(kind), candidate, board, latest); };
  const still = { moved_at: "2026-10-19T12:00:00Z" };
  expect([solved("proposed", still), solved("proposed", { ...still, stage_id: "screen" }), solved("proposed", { moved_at: "2026-10-21T12:00:00Z" }), solved("proposed", { ...still, discard: {} })]).toEqual([false, true, true, true]);
  // They came in at that moment: that alone solves nothing.
  expect([solved("arrived", { moved_at: AT }), solved("arrived", { stage_id: "screen" })]).toEqual([false, true]);
});

it.each([
  ["approval_waiting", { status: "waiting" }, false], ["approval_waiting", { status: "approved" }, true], ["approval_waiting", { status: "waiting", id: "other" }, true], ["approval_waiting", null, true],
  ["approval_question", { status: "waiting", question: true }, false], ["approval_question", { status: "waiting", question: false }, true], ["approval_question", { status: "waiting", question: true, id: "other" }, true],
  ["team_declined", { status: "rejected" }, false], ["team_declined", null, true], ["team_approved", { status: "approved" }, false], ["team_approved", { status: "waiting", id: "other" }, true],
] as const)("%s with %o is over: %s", (kind, asked, solved) => {
  const shown = approvalItem(kind, { at: AT, candidates: [candidate] }), [board, latest] = world(asked ? { approval: { id: shown.approval!.id, ...asked } } : {});
  expect(isSolved(shown, candidate, board, latest)).toBe(solved);
});
