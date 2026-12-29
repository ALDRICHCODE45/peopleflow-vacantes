import type { Submission } from "@/features/client-submissions/model";
import type { Board } from "@/features/pipeline-movement/model";
import type { InboxItem } from "./model";

const ABOUT_THE_INTERVIEW: readonly InboxItem["kind"][] = ["interview_declined", "interview_no_link", "interview_unconfirmed", "interview_left"];
type Candidate = InboxItem["candidates"][number];

/**
 * Whether the board already shows that this is no longer pending for this person, wherever it was solved. It follows the
 * rules by which the API stops listing it (recruiter-inbox-v1, C2), so that the screen answers at once.
 */
export function isSolved(item: InboxItem, candidate: Candidate, board: Board, latest: ReadonlyMap<string, Submission>): boolean {
  // Those are about the interview and not about the person: its own reading says it (`InterviewMatter`).
  if (ABOUT_THE_INTERVIEW.includes(item.kind)) return false;
  const person = board.participations.find(entry => entry.id === candidate.participation_id);
  if (!person || person.discard) return true;
  const submission = latest.get(candidate.participation_id);
  switch (item.kind) {
    case "question": return submission?.id !== candidate.submission_id || !submission?.has_unanswered_messages;
    case "to_move": case "declined": return submission?.id !== candidate.submission_id || Date.parse(person.moved_at) > Date.parse(item.at);
    // Moving them says enough about how it went.
    case "interview_how": case "interview_next": return Date.parse(person.moved_at) > Date.parse(item.at);
    case "stalled": return person.stage_id !== item.stage?.id || submission?.status === "sent";
    // A rule proposes while nothing else happens to them, and an arrival is of whoever is still there.
    case "proposed": return person.stage_id !== item.stage?.id || Date.parse(person.moved_at) > Date.parse(item.at);
    case "arrived": return person.stage_id !== item.stage?.id;
    // Answered, asked again or no longer there.
    case "approval_question": return person.approval?.id !== item.approval?.id || !person.approval?.question;
    case "approval_waiting": return person.approval?.id !== item.approval?.id || person.approval?.status !== "waiting";
    case "team_declined": case "team_approved": return person.approval?.id !== item.approval?.id || Date.parse(person.moved_at) > Date.parse(item.at);
    default: return submission?.id !== candidate.submission_id || submission?.status !== "sent";
  }
}
