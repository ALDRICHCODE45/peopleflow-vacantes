import type { Submission } from "@/features/client-submissions/model";
import type { Board } from "@/features/pipeline-movement/model";
import type { InboxItem } from "./model";

type Candidate = InboxItem["candidates"][number];

/**
 * Whether the board already shows that this is no longer pending for this person, wherever it was solved. It follows the
 * rules by which the API stops listing it (recruiter-inbox-v1, C2), so that the screen answers at once.
 */
export function isSolved(item: InboxItem, candidate: Candidate, board: Board, latest: ReadonlyMap<string, Submission>): boolean {
  const person = board.participations.find(entry => entry.id === candidate.participation_id);
  if (!person || person.discard) return true;
  const submission = latest.get(candidate.participation_id);
  switch (item.kind) {
    case "question": return submission?.id !== candidate.submission_id || !submission?.has_unanswered_messages;
    case "to_move": case "declined": return submission?.id !== candidate.submission_id || Date.parse(person.moved_at) > Date.parse(item.at);
    case "stalled": return person.stage_id !== item.stage?.id || submission?.status === "sent";
    default: return submission?.id !== candidate.submission_id || submission?.status !== "sent";
  }
}
